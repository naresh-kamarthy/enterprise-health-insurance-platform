output "cluster_name" {
  value = module.eks.cluster_name
}

output "cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "configure_kubectl" {
  description = "Command to configure kubectl for this cluster."
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}

output "ecr_registry" {
  description = "Registry prefix for image references (set as global.imageRegistry in Helm)."
  value       = aws_ecr_repository.service["ehim/api-gateway"].repository_url
}

output "redis_endpoint" {
  description = "Primary Redis endpoint — set as config.REDIS_URL (rediss://)."
  value       = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "documents_bucket" {
  value = aws_s3_bucket.documents.bucket
}

output "secrets_manager_arn" {
  description = "Set as secretsManager.arn in Helm values for bootstrap secret loading."
  value       = aws_secretsmanager_secret.ehim.arn
}

output "postgres_endpoint" {
  description = "RDS PostgreSQL endpoint — set as POSTGRES_URL in service config/secrets."
  value       = aws_db_instance.postgres.endpoint
  sensitive   = true
}

output "helm_install" {
  description = "Install the platform after pushing images to ECR."
  value       = "helm install ehim deploy/helm/ehim --set global.imageRegistry=${split("/", aws_ecr_repository.service["ehim/api-gateway"].repository_url)[0]} --set secretsManager.arn=${aws_secretsmanager_secret.ehim.arn} --set secretsManager.region=${var.aws_region} --set global.domain=${var.domain_name}"
}

output "acm_certificate_arn" {
  description = "ACM cert ARN for the ingress — pass to Helm as the alb.ingress.kubernetes.io/certificate-arn annotation."
  value       = var.domain_name != "" ? aws_acm_certificate.ehim[0].arn : ""
}

output "acm_validation_records" {
  description = "DNS records to create when route53_zone_id is not managed by Terraform."
  value = var.domain_name != "" && var.route53_zone_id == "" ? [
    for dvo in aws_acm_certificate.ehim[0].domain_validation_options : {
      name  = dvo.resource_record_name
      type  = dvo.resource_record_type
      value = dvo.resource_record_value
    }
  ] : []
}
