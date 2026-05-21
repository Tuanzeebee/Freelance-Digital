# Placeholder Terraform module for VPS provisioning.
# Replace provider and resources for your target cloud (Hetzner, DigitalOcean, AWS, etc.).

terraform {
  required_version = ">= 1.5.0"
  required_providers {
    # Example:
    # hcloud = {
    #   source  = "hetznercloud/hcloud"
    #   version = "~> 1.45"
    # }
  }
}

variable "environment" {
  type    = string
  default = "staging"
}

output "environment" {
  value = var.environment
}
