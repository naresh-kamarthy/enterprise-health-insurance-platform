terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Remote state is mandatory for team use — configure a backend, e.g.:
  #   backend "s3" {
  #     bucket         = "ehim-terraform-state"
  #     key            = "prod/terraform.tfstate"
  #     region         = "ap-south-1"
  #     dynamodb_table = "ehim-terraform-locks"
  #     encrypt        = true
  #   }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "ehim"
      ManagedBy   = "terraform"
      Environment = var.environment
    }
  }
}
