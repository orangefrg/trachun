import "./load-root-env";
import { Telegraf } from "telegraf";

const token = process.env.TELEGRAM_BOT_TOKEN;
const baseUrl = (process.env.TRACHUN_WEB_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const botSecret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";

if (!token) {
  console.error("TELEGRAM_BOT_TOKEN is required");
  process.exit(1);
}
if (!botSecret) {
  console.error("TELEGRAM_WEBHOOK_SECRET is required");
  process.exit(1);
}

const bot = new Telegraf(token);

/** Remaining attempts when waiting for a pasted Zenmoney API token (starts at 2). */
const awaitingZenmoneyToken = new Map<string, number>();

type ZenAcc = { id: string; title: string; instrument: number; role?: string; ledgerUserId?: number };
/** Last `/accounts` result per chat, for `/account <n>`. */
const lastAccountsByChat = new Map<string, ZenAcc[]>();

/** Serialized parsed+categorized receipt per chat (for `/submit`). */
const lastReceiptByChat = new Map<string, string>();

type ReceiptLine = {
  name: string;
  quantity: string;
  total: { amount: string; currency: string };
  categoryId?: string;
};

type ParsedReceiptLite = {
  shopName: string;
  purchasedAt: string;
  items: ReceiptLine[];
};

const TELEGRAM_MAX = 3900;

function chunkTelegramMessage(text: string, max = TELEGRAM_MAX): string[] {
  const chunks: string[] = [];
  let rest = text.trimEnd();
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < Math.floor(max / 2)) cut = max;
    chunks.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).replace(/^\n+/, "");
  }
  if (rest.length) chunks.push(rest);
  return chunks.length ? chunks : [""];
}

function formatReceiptPreview(
  receipt: ParsedReceiptLite,
  categoryLabels: Record<string, string> | undefined,
): string {
  const when = new Date(receipt.purchasedAt).toLocaleString();
  const header = `📄 ${receipt.shopName}\n${when}\n${receipt.items.length} lines\n`;
  const lines = receipt.items.map((it, i) => {
    const cid = it.categoryId ?? "?";
    const lab = categoryLabels?.[cid] ?? cid;
    const nm = it.name.length > 72 ? `${it.name.slice(0, 69)}…` : it.name;
    return `${i + 1}. ${nm}\n   ${lab} — ${it.total.amount} ${it.total.currency} (×${it.quantity})`;
  });
  return `${header}\n${lines.join("\n\n")}\n\n—\nUse /submit to post to Zenmoney.`;
}

async function api(path: string, init: RequestInit = {}, chatId?: string) {
  const headers = new Headers(init.headers);
  headers.set("x-trachun-bot-secret", botSecret);
  if (chatId) headers.set("x-telegram-chat-id", chatId);
  return fetch(`${baseUrl}${path}`, { ...init, headers });
}

async function trySaveZenmoneyToken(chatId: string, plain: string) {
  return api(
    "/api/telegram/zenmoney-api-token",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: plain }),
    },
    chatId,
  );
}

/** First http(s) URL from QR decode response. */
function pickVerificationUrl(urls: string[]): string | null {
  for (const u of urls) {
    try {
      const x = new URL(u);
      if (x.protocol === "http:" || x.protocol === "https:") return u;
    } catch {
      /* skip */
    }
  }
  return null;
}

async function parseUrlForChat(chatId: string, url: string) {
  const res = await api(
    "/api/telegram/receipt-parse",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    },
    chatId,
  );
  const data = (await res.json().catch(() => ({}))) as {
    receipt?: ParsedReceiptLite;
    categoryLabels?: Record<string, string>;
    error?: string;
  };
  return { ok: res.ok, res, data };
}

async function replyPreview(ctx: { reply: (t: string) => Promise<unknown> }, preview: string) {
  for (const part of chunkTelegramMessage(preview)) {
    await ctx.reply(part);
  }
}

bot.start(async (ctx) => {
  await ctx.reply(
    [
      "Trachun bot",
      "",
      "Commands:",
      "/link <token> — link this chat (generate token in the web UI)",
      "/zenmoney — set your Zenmoney personal API token (two attempts)",
      "/token [paste] — same; you can paste on the same line as /token",
      "/accounts — list Zenmoney accounts (then /account <n>)",
      "/account <n> — choose expense account from last /accounts list",
      "/url <https://...> — parse & categorize a PURS verification URL (preview + /submit)",
      "/submit — submit the last previewed receipt to Zenmoney",
      "",
      "Send a photo of a fiscal QR: URL is read, receipt is parsed and categorized, then you get a line-by-line preview before /submit.",
    ].join("\n"),
  );
});

bot.command("link", async (ctx) => {
  const tokenArg = ctx.message.text.split(/\s+/).slice(1).join(" ").trim();
  if (!tokenArg) {
    await ctx.reply("Usage: /link <token>");
    return;
  }
  const chatId = String(ctx.chat?.id ?? "");
  const res = await api(
    "/api/telegram/confirm-link",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: tokenArg, chatId }),
    },
    chatId,
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    await ctx.reply(`Link failed: ${(data as { error?: string }).error ?? res.status}`);
    return;
  }
  await ctx.reply("Linked successfully.");
});

function startZenmoneyPrompt(chatId: string) {
  awaitingZenmoneyToken.set(chatId, 2);
}

bot.command(["zenmoney", "zm"], async (ctx) => {
  const chatId = String(ctx.chat?.id ?? "");
  startZenmoneyPrompt(chatId);
  await ctx.reply(
    "Send your Zenmoney personal API token (app: Settings → token for API).\nIf it is wrong, you can send it one more time.",
  );
});

bot.command("token", async (ctx) => {
  const chatId = String(ctx.chat?.id ?? "");
  const arg = ctx.message.text.split(/\s+/).slice(1).join(" ").trim();
  if (arg.length >= 8) {
    const res = await trySaveZenmoneyToken(chatId, arg);
    const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    if (res.ok) {
      awaitingZenmoneyToken.delete(chatId);
      await ctx.reply("Zenmoney token saved.");
      return;
    }
    await ctx.reply(
      `Zenmoney did not accept that token: ${data.message ?? data.error ?? res.status}. Use /zenmoney to try again (you can paste twice).`,
    );
    return;
  }
  startZenmoneyPrompt(chatId);
  await ctx.reply(
    "Send your Zenmoney API token as the next message, or use: /token <paste>\nYou get two attempts if Zenmoney rejects the token.",
  );
});

bot.command("accounts", async (ctx) => {
  const chatId = String(ctx.chat?.id ?? "");
  const res = await api("/api/telegram/zenmoney-accounts", { method: "GET" }, chatId);
  const data = (await res.json().catch(() => ({}))) as { accounts?: ZenAcc[]; error?: string };
  if (!res.ok) {
    await ctx.reply(`Accounts failed: ${data.error ?? res.status}`);
    return;
  }
  const accounts = data.accounts ?? [];
  lastAccountsByChat.set(chatId, accounts);
  if (!accounts.length) {
    await ctx.reply("No accounts returned from Zenmoney.");
    return;
  }
  const max = 35;
  const lines = accounts.slice(0, max).map((a, i) => `${i + 1}. ${a.title} (instrument ${a.instrument})`);
  const more = accounts.length > max ? `\n… and ${accounts.length - max} more (narrow in app)` : "";
  await ctx.reply(`Zenmoney accounts:\n${lines.join("\n")}${more}\n\nPick: /account <number>`);
});

bot.command("account", async (ctx) => {
  const raw = ctx.message.text.split(/\s+/)[1]?.trim();
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n < 1) {
    await ctx.reply("Usage: /account <number> — use the number from /accounts");
    return;
  }
  const chatId = String(ctx.chat?.id ?? "");
  const list = lastAccountsByChat.get(chatId);
  const acc = list?.[n - 1];
  if (!acc) {
    await ctx.reply("Unknown index. Run /accounts again, then /account <n>.");
    return;
  }
  const res = await api(
    "/api/telegram/zenmoney-account",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        accountId: acc.id,
        instrumentId: acc.instrument,
        title: acc.title,
        ...(acc.ledgerUserId != null && Number.isFinite(acc.ledgerUserId)
          ? { ledgerUserId: acc.ledgerUserId }
          : {}),
      }),
    },
    chatId,
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    await ctx.reply(`Save failed: ${(data as { error?: string }).error ?? res.status}`);
    return;
  }
  await ctx.reply(`Expense account set to: ${acc.title}`);
});

bot.command("url", async (ctx) => {
  const raw = ctx.message.text.split(/\s+/).slice(1).join(" ").trim();
  let urlStr: string;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      await ctx.reply("Usage: /url <http(s)://… verification URL>");
      return;
    }
    urlStr = u.toString();
  } catch {
    await ctx.reply("Usage: /url <valid http(s) URL>");
    return;
  }
  const chatId = String(ctx.chat?.id ?? "");
  await ctx.reply("Fetching receipt and categorizing…");
  const { ok, data } = await parseUrlForChat(chatId, urlStr);
  if (!ok || !data.receipt) {
    await ctx.reply(`Parse failed: ${data.error ?? "unknown"}`);
    return;
  }
  lastReceiptByChat.set(chatId, JSON.stringify(data.receipt));
  const preview = formatReceiptPreview(data.receipt, data.categoryLabels);
  await replyPreview(ctx, preview);
});

bot.command("submit", async (ctx) => {
  const chatId = String(ctx.chat?.id ?? "");
  const json = lastReceiptByChat.get(chatId);
  if (!json) {
    await ctx.reply("Nothing to submit. Send a QR photo or use /url with a verification link first.");
    return;
  }
  const res = await api(
    "/api/telegram/receipt-submit",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receipt: JSON.parse(json) }),
    },
    chatId,
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    await ctx.reply(`Submit failed: ${(data as { error?: string }).error ?? res.status}`);
    return;
  }
  const deduped = (data as { deduped?: boolean }).deduped;
  await ctx.reply(deduped ? "Already imported (deduped)." : "Submitted to Zenmoney.");
});

bot.on("photo", async (ctx) => {
  const photos = ctx.message.photo;
  const best = photos?.[photos.length - 1];
  if (!best) return;
  const file = await ctx.telegram.getFileLink(best.file_id);
  const imgRes = await fetch(file.href);
  const buf = Buffer.from(await imgRes.arrayBuffer());
  const chatId = String(ctx.chat?.id ?? "");
  const fd = new FormData();
  fd.append("file", new Blob([buf], { type: "image/jpeg" }), "qr.jpg");
  const res = await api("/api/telegram/qr-decode", { method: "POST", body: fd }, chatId);
  const data = (await res.json().catch(() => ({}))) as { urls?: string[]; error?: string };
  if (!res.ok) {
    await ctx.reply(`QR decode failed: ${data.error ?? res.status}`);
    return;
  }
  const urls = data.urls ?? [];
  const firstUrl = pickVerificationUrl(urls);
  if (!firstUrl) {
    await ctx.reply("No http(s) URL found in image. Paste the link with /url …");
    return;
  }
  await ctx.reply("Fetching receipt and categorizing…");
  const parsed = await parseUrlForChat(chatId, firstUrl);
  if (!parsed.ok || !parsed.data.receipt) {
    await ctx.reply(`Parse failed: ${parsed.data.error ?? "unknown"}`);
    return;
  }
  lastReceiptByChat.set(chatId, JSON.stringify(parsed.data.receipt));
  const preview = formatReceiptPreview(parsed.data.receipt, parsed.data.categoryLabels);
  await replyPreview(ctx, preview);
});

bot.on("text", async (ctx, next) => {
  const text = ctx.message.text ?? "";
  if (text.startsWith("/")) {
    return typeof next === "function" ? next() : undefined;
  }
  const chatId = String(ctx.chat?.id ?? "");
  const remaining = awaitingZenmoneyToken.get(chatId);
  if (remaining === undefined) {
    return typeof next === "function" ? next() : undefined;
  }

  const res = await trySaveZenmoneyToken(chatId, text.trim());
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (res.ok) {
    awaitingZenmoneyToken.delete(chatId);
    await ctx.reply("Zenmoney token saved.");
    return;
  }

  const msg = data.message ?? data.error ?? `HTTP ${res.status}`;
  const nextRemaining = remaining - 1;
  if (nextRemaining > 0) {
    awaitingZenmoneyToken.set(chatId, nextRemaining);
    await ctx.reply(
      `That token was not accepted (${msg}). Please send your Zenmoney API token again (one more try).`,
    );
    return;
  }

  awaitingZenmoneyToken.delete(chatId);
  await ctx.reply(
    `Still invalid (${msg}). Use /zenmoney when you have the correct token (you will get two attempts again).`,
  );
});

void bot.launch().then(() => {
  console.log("Telegram bot running");
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
