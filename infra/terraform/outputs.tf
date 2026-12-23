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

output "helm_install" {
  description = "Install the platform after pushing images to ECR."
  value       = "helm install ehim deploy/helm/ehim --set global.imageRegistry=${split("/", aws_ecr_repository.service["ehim/api-gateway"].repository_url)[0]} --set secretsManager.arn=${aws_secretsmanager_secret.ehim.arn} --set secretsManager.region=${var.aws_region} --set global.domain=${var.domain_name}"
}
