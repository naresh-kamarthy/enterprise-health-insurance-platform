variable "aws_region" {
  description = "AWS region for all resources (India baseline: ap-south-1)."
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Deployment environment name (dev/staging/prod)."
  type        = string
  default     = "prod"
}

variable "cluster_name" {
  description = "EKS cluster name."
  type        = string
  default     = "ehim"
}

variable "vpc_cidr" {
  description = "CIDR block for the platform VPC."
  type        = string
  default     = "10.40.0.0/16"
}

variable "azs" {
  description = "Availability zones to spread subnets across."
  type        = list(string)
  default     = ["ap-south-1a", "ap-south-1b"]
}

variable "node_instance_types" {
  description = "Instance types for the EKS managed node group."
  type        = list(string)
  default     = ["m7i-flex.large"]
}

variable "node_desired_size" {
  description = "Desired node count."
  type        = number
  default     = 1
}

variable "node_min_size" {
  description = "Minimum node count."
  type        = number
  default     = 1
}

variable "node_max_size" {
  description = "Maximum node count (headroom for rolling deploys / cluster autoscaler)."
  type        = number
  default     = 3
}

variable "documents_bucket_name" {
  description = "Globally-unique S3 bucket name for claims document storage."
  type        = string
}

variable "redis_node_type" {
  description = "ElastiCache node type for the Redis replication group."
  type        = string
  default     = "cache.t4g.small"
}

variable "domain_name" {
  description = "Public hostname served by the ingress (e.g. ehim.careshield.com)."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for the domain. When set together with domain_name, ACM DNS validation records are managed automatically. Leave empty to create validation records manually from terraform output."
  type        = string
  default     = ""
}
