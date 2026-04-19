"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ParsedReceipt } from "@trachun/shared";
import { CATEGORIES } from "@/config/categories";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ZenmoneyStatus = {
  configured: boolean;
  mode: string | null;
  accountSelected: boolean;
  accountId: string | null;
  accountTitle: string | null;
};

type ZenAccount = { id: string; title: string; instrument: number; role?: string; ledgerUserId?: number };

type ZenCategoryDiff = {
  ledgerUserId: number;
  matched: { categoryId: string; categoryLabel: string; tagId: string; tagTitle: string }[];
  onlyInZenmoney: { id: string; title: string }[];
  onlyInApp: { id: string; label: string }[];
  tagMap: Record<string, string>;
};

export default function HomePage() {
  const [url, setUrl] = useState("");
  const [receipt, setReceipt] = useState<ParsedReceipt | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [linkToken, setLinkToken] = useState<string>("");
  const [zenToken, setZenToken] = useState("");
  const [zmStatus, setZmStatus] = useState<ZenmoneyStatus | null>(null);
  const [zenAttemptsLeft, setZenAttemptsLeft] = useState(2);
  const [accounts, setAccounts] = useState<ZenAccount[]>([]);
  const [accountSelectId, setAccountSelectId] = useState("");
  const [catDiff, setCatDiff] = useState<ZenCategoryDiff | null>(null);
  const [deleteZenTagIds, setDeleteZenTagIds] = useState<string[]>([]);

  const loadCategoryDiff = useCallback(async () => {
    const r = await fetch("/api/zenmoney/category-diff", { credentials: "include" });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "Failed to load category diff");
    setCatDiff(d as ZenCategoryDiff);
    setDeleteZenTagIds([]);
  }, []);

  const refreshZmStatus = useCallback(async (): Promise<ZenmoneyStatus> => {
    const r = await fetch("/api/zenmoney/status", { credentials: "include" });
    const d = (await r.json()) as ZenmoneyStatus;
    setZmStatus(d);
    return d;
  }, []);

  const loadAccounts = useCallback(async () => {
    const r = await fetch("/api/zenmoney/accounts", { credentials: "include" });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error ?? "Failed to load accounts");
    const list = (data.accounts as ZenAccount[]) ?? [];
    setAccounts(list);
    return list;
  }, []);

  useEffect(() => {
    void fetch("/api/session/bootstrap", { credentials: "include" })
      .then(() => refreshZmStatus())
      .then(async (d) => {
        if (d.configured) {
          try {
            await loadAccounts();
            if (d.accountId) setAccountSelectId(d.accountId);
          } catch {
            /* token ok but account list can fail; user can refresh */
          }
          try {
            await loadCategoryDiff();
          } catch {
            /* optional until ledger user resolvable */
          }
        }
      })
      .catch(() => null);
  }, [loadAccounts, loadCategoryDiff, refreshZmStatus]);

  const categoryOptions = useMemo(() => CATEGORIES, []);

  async function saveZenmoneyToken() {
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/zenmoney/api-token", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: zenToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        const next = zenAttemptsLeft - 1;
        setZenAttemptsLeft(Math.max(0, next));
        if (next > 0) {
          setStatus(
            `Zenmoney did not accept that token: ${data.message ?? data.error ?? res.status}. Please try again (one more try).`,
          );
        } else {
          setStatus(
            `Still invalid: ${data.message ?? data.error ?? res.status}. Enter a new token below (you have 2 attempts again).`,
          );
          setZenAttemptsLeft(2);
        }
        return;
      }
      setZenToken("");
      setZenAttemptsLeft(2);
      setAccountSelectId("");
      await refreshZmStatus();
      try {
        const list = await loadAccounts();
        if (list.length) setAccountSelectId(list[0].id);
      } catch (e) {
        setStatus(`Token saved. Could not load accounts yet: ${e instanceof Error ? e.message : "error"}`);
        return;
      }
      setStatus("Zenmoney API token saved. Pick an expense account below.");
      try {
        await loadCategoryDiff();
      } catch {
        /* category diff optional until account selected */
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function refreshAccountsClick() {
    setBusy(true);
    setStatus("");
    try {
      const list = await loadAccounts();
      if (!list.length) setStatus("No accounts returned from Zenmoney.");
      else setStatus(`Loaded ${list.length} accounts.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function saveAccountSelection() {
    const acc = accounts.find((a) => a.id === accountSelectId);
    if (!acc) {
      setStatus("Choose an account from the list.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/zenmoney/account", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: acc.id,
          instrumentId: acc.instrument,
          title: acc.title,
          ...(acc.ledgerUserId != null && Number.isFinite(acc.ledgerUserId)
            ? { ledgerUserId: acc.ledgerUserId }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save account");
      await refreshZmStatus();
      setStatus("Expense account updated.");
      try {
        await loadCategoryDiff();
      } catch {
        /* ignore */
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function fetchParseAndSetReceipt(targetUrl: string): Promise<void> {
    const res = await fetch("/api/receipts/parse", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: targetUrl }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Parse failed");
    setReceipt(data.receipt as ParsedReceipt);
    setOverrides({});
  }

  async function parseReceipt() {
    setBusy(true);
    setStatus("");
    try {
      const u = url.trim();
      if (!u) {
        setStatus("Enter a verification URL.");
        return;
      }
      setStatus("Fetching receipt and categorizing…");
      await fetchParseAndSetReceipt(u);
      setStatus("Done. Review categories if needed, then submit to Zenmoney.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function submitReceipt() {
    if (!receipt) return;
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/receipts/submit", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ receipt, overrides }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Submit failed");
      setStatus(data.deduped ? "Already imported (deduped)." : "Submitted to Zenmoney.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function decodeQr(file: File) {
    setBusy(true);
    setStatus("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/qr/decode", { method: "POST", credentials: "include", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Decode failed");
      const rawUrls = (data.urls as string[] | undefined) ?? [];
      const firstUrl = rawUrls.find((u) => u.startsWith("https://") || u.startsWith("http://"));
      if (firstUrl) {
        setUrl(firstUrl);
        try {
          setStatus("Fetching receipt and categorizing…");
          await fetchParseAndSetReceipt(firstUrl);
          setStatus("Done. Review categories if needed, then submit to Zenmoney.");
        } catch (e) {
          setReceipt(null);
          setOverrides({});
          setStatus(e instanceof Error ? e.message : "Parse failed");
        }
      } else {
        setStatus("No URL found in QR. Paste the verification link manually.");
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function refreshCategoryDiffClick() {
    setBusy(true);
    setStatus("");
    try {
      await loadCategoryDiff();
      setStatus("Zenmoney category diff refreshed.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function createMissingZenTags() {
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/zenmoney/category-sync", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ createMissing: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Sync failed");
      setCatDiff(data as ZenCategoryDiff);
      setDeleteZenTagIds([]);
      setStatus("Created missing tags in Zenmoney.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelectedZenTags() {
    if (!deleteZenTagIds.length) {
      setStatus("Select one or more Zenmoney-only tags using the checkboxes, then press delete again.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/zenmoney/category-sync", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deleteTagIds: deleteZenTagIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Delete failed");
      setCatDiff(data as ZenCategoryDiff);
      setDeleteZenTagIds([]);
      setStatus("Deleted selected Zenmoney-only tags.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function createTelegramLink() {
    setBusy(true);
    setLinkToken("");
    try {
      const res = await fetch("/api/telegram/create-link-token", { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setLinkToken(data.token as string);
      setStatus("Send this token to the bot with /link <token>");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  const zenConfigured = zmStatus?.configured ?? null;
  const zenMode = zmStatus?.mode ?? null;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Trachun</h1>
        <p className="text-muted-foreground">Serbian fiscal QR → Zenmoney</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Zenmoney</CardTitle>
          <CardDescription>
            Paste your personal API token from the Zenmoney app (no OAuth app registration). If Zenmoney rejects it,
            fix the token and try again (two attempts per save).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Status:{" "}
            {zenConfigured === null
              ? "…"
              : zenConfigured
                ? `connected (${zenMode ?? "?"})`
                : "not configured"}
          </p>
          <div className="grid gap-2">
            <Label htmlFor="zm-token">Zenmoney API token</Label>
            <Input
              id="zm-token"
              type="password"
              autoComplete="off"
              placeholder="Paste token from Zenmoney settings"
              value={zenToken}
              onChange={(e) => setZenToken(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy || zenToken.trim().length < 8} onClick={() => void saveZenmoneyToken()}>
              Save token
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href="/api/zenmoney/oauth/start">Legacy OAuth (optional)</a>
            </Button>
          </div>
        </CardContent>
      </Card>

      {zenConfigured ? (
        <Card>
          <CardHeader>
            <CardTitle>Zenmoney expense account</CardTitle>
            <CardDescription>
              Accounts are loaded from Zenmoney on demand. Pick where outgoing receipt totals should be booked. You can
              change this any time.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Selected:{" "}
              {zmStatus?.accountSelected && zmStatus.accountTitle
                ? zmStatus.accountTitle
                : zmStatus?.accountSelected
                  ? "saved (refresh status if title missing)"
                  : "none — required before submit"}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={() => void refreshAccountsClick()}>
                Refresh account list
              </Button>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="zm-acct">Account</Label>
              <select
                id="zm-acct"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={accountSelectId}
                onChange={(e) => setAccountSelectId(e.target.value)}
              >
                <option value="">Choose an account…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} (instrument {a.instrument}
                    {a.role ? `, ${a.role}` : ""})
                  </option>
                ))}
              </select>
            </div>
            <Button type="button" disabled={busy || !accountSelectId} onClick={() => void saveAccountSelection()}>
              Save expense account
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {zenConfigured ? (
        <Card>
          <CardHeader>
            <CardTitle>Zenmoney categories (tags)</CardTitle>
            <CardDescription>
              Expense-capable Zenmoney tags are compared to Trachun categories. Income-only tags are ignored. Create
              missing tags so receipt lines can be posted with the right category; optionally remove Zenmoney-only tags
              you do not need.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={() => void refreshCategoryDiffClick()}>
                Refresh category diff
              </Button>
              <Button
                type="button"
                disabled={busy || !catDiff?.onlyInApp.length}
                onClick={() => void createMissingZenTags()}
              >
                Create missing tags in Zenmoney
              </Button>
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void deleteSelectedZenTags()}>
                Delete selected Zenmoney-only tags
              </Button>
            </div>
            {catDiff ? (
              <div className="grid gap-4 text-sm">
                <p className="text-muted-foreground">
                  Matched {catDiff.matched.length} / {CATEGORIES.length} app categories to Zenmoney expense tags.
                </p>
                {catDiff.onlyInApp.length > 0 ? (
                  <div>
                    <p className="font-medium">In Trachun but not in Zenmoney (as expense tag)</p>
                    <ul className="mt-1 list-inside list-disc text-muted-foreground">
                      {catDiff.onlyInApp.map((c) => (
                        <li key={c.id}>
                          {c.label} <span className="font-mono text-xs">({c.id})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {catDiff.onlyInZenmoney.length > 0 ? (
                  <div>
                    <p className="font-medium">In Zenmoney only (expense tags, not mapped to Trachun)</p>
                    <p className="text-muted-foreground">
                      Tick the tags to remove, then use the delete button (Zenmoney may still block system tags).
                    </p>
                    <ul className="mt-2 grid gap-2">
                      {catDiff.onlyInZenmoney.map((t) => (
                        <li key={t.id}>
                          <label className="flex cursor-pointer items-start gap-2">
                            <input
                              type="checkbox"
                              className="mt-1"
                              checked={deleteZenTagIds.includes(t.id)}
                              onChange={() =>
                                setDeleteZenTagIds((xs) =>
                                  xs.includes(t.id) ? xs.filter((x) => x !== t.id) : [...xs, t.id],
                                )
                              }
                            />
                            <span>
                              {t.title}{" "}
                              <span className="font-mono text-xs text-muted-foreground">{t.id}</span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-muted-foreground">No extra Zenmoney-only expense tags beyond Trachun labels.</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Load a diff to see Zenmoney vs app categories.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Receipt</CardTitle>
          <CardDescription>
            Paste a PURS verification URL, or upload a QR image. After a valid URL is read from the QR, the receipt is
            parsed and categorized automatically so you can review lines before submitting.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-2">
            <Label htmlFor="url">Verification URL</Label>
            <Input
              id="url"
              placeholder="https://suf.purs.gov.rs/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy || !url} onClick={() => void parseReceipt()}>
              Parse & categorize
            </Button>
            <div className="grid gap-2">
              <Label htmlFor="qr">QR image</Label>
              <Input
                id="qr"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void decodeQr(f);
                }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {receipt ? (
        <Card>
          <CardHeader>
            <CardTitle>Preview</CardTitle>
            <CardDescription>
              {receipt.shopName} · {new Date(receipt.purchasedAt).toLocaleString()} · {receipt.items.length} lines
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-2 text-left">Item</th>
                    <th className="p-2 text-right">Qty</th>
                    <th className="p-2 text-right">Total</th>
                    <th className="p-2 text-left">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((it, lineIdx) => (
                    <tr key={`line-${lineIdx}`} className="border-t">
                      <td className="p-2">{it.name}</td>
                      <td className="p-2 text-right">{it.quantity}</td>
                      <td className="p-2 text-right">
                        {it.total.amount} {it.total.currency}
                      </td>
                      <td className="p-2">
                        <select
                          className="w-full rounded border bg-background p-1"
                          value={overrides[String(lineIdx)] ?? it.categoryId ?? ""}
                          onChange={(e) =>
                            setOverrides((o) => ({
                              ...o,
                              [String(lineIdx)]: e.target.value,
                            }))
                          }
                        >
                          <option value="">Auto</option>
                          {categoryOptions.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button disabled={busy} onClick={() => void submitReceipt()}>
              Submit to Zenmoney
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Telegram</CardTitle>
          <CardDescription>Link your Telegram chat to the same account.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Button variant="outline" disabled={busy} onClick={() => void createTelegramLink()}>
            Generate link token
          </Button>
          {linkToken ? (
            <div className="rounded-md border bg-muted p-3 font-mono text-sm">{linkToken}</div>
          ) : null}
        </CardContent>
      </Card>

      {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
    </main>
  );
}
