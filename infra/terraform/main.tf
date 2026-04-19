terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  type    = string
  default = "eu-central-1"
}

variable "table_prefix" {
  type    = string
  default = "trachun_"
}

resource "aws_dynamodb_table" "main" {
  name         = "${var.table_prefix}main"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  tags = {
    Project = "trachun"
  }
}

output "dynamodb_table_name" {
  value = aws_dynamodb_table.main.name
}
