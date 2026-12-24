# ---------------------------------------------------------------------------
# Network — dedicated VPC with public/private subnets across two AZs.
# EKS nodes and ElastiCache live in private subnets; only the ALB ingress is
# internet-facing.
# ---------------------------------------------------------------------------
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.17"

  name = "${var.cluster_name}-vpc"
  cidr = var.vpc_cidr
  azs  = var.azs

  public_subnets  = [for i, az in var.azs : cidrsubnet(var.vpc_cidr, 4, i)]
  private_subnets = [for i, az in var.azs : cidrsubnet(var.vpc_cidr, 4, i + 8)]

  enable_nat_gateway     = true
  single_nat_gateway     = var.environment != "prod"
  one_nat_gateway_per_az = var.environment == "prod"

  enable_dns_hostnames = true
  enable_dns_support   = true

  # EKS control-plane ENIs require these tags on the subnets.
  public_subnet_tags = {
    "kubernetes.io/role/elb" = 1
  }
  private_subnet_tags = {
    "kubernetes.io/role/internal-elb" = 1
  }
}

# ---------------------------------------------------------------------------
# EKS cluster + managed node group
# ---------------------------------------------------------------------------
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.24"

  cluster_name    = var.cluster_name
  cluster_version = "1.33"

  cluster_endpoint_public_access = true
  # Restrict to your office/VPN CIDRs in production:
  # cluster_endpoint_public_access_cidrs = ["203.0.113.10/32"]

  vpc_id                   = module.vpc.vpc_id
  subnet_ids               = module.vpc.private_subnets
  control_plane_subnet_ids = module.vpc.private_subnets

  eks_managed_node_groups = {
    default = {
      instance_types = var.node_instance_types
      min_size       = var.node_min_size
      max_size       = var.node_max_size
      desired_size   = var.node_desired_size

      labels = {
        workload = "ehim"
      }

      tags = {
        Name = "ehim-node"
      }
    }
  }

}

# EKS addons are managed as first-class resources so versions stay explicit
# and upgrades are reviewable in plan output.
resource "aws_eks_addon" "coredns" {
  cluster_name                = module.eks.cluster_name
  addon_name                  = "coredns"
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"
}

resource "aws_eks_addon" "kube_proxy" {
  cluster_name                = module.eks.cluster_name
  addon_name                  = "kube-proxy"
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"
}

resource "aws_eks_addon" "vpc_cni" {
  cluster_name                = module.eks.cluster_name
  addon_name                  = "vpc-cni"
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"
}

# IRSA role for the EBS CSI driver so pods can provision EBS volumes.
resource "aws_iam_role" "ebs_csi" {
  name = "${var.cluster_name}-ebs-csi"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Federated = module.eks.oidc_provider_arn
      }
      Action = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${module.eks.oidc_provider}:aud" = "sts.amazonaws.com"
          "${module.eks.oidc_provider}:sub" = "system:serviceaccount:kube-system:ebs-csi-controller-sa"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ebs_csi" {
  role       = aws_iam_role.ebs_csi.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonEBSCSIDriverPolicy"
}

resource "aws_eks_addon" "ebs_csi" {
  cluster_name                = module.eks.cluster_name
  addon_name                  = "aws-ebs-csi-driver"
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"

  service_account_role_arn = aws_iam_role.ebs_csi.arn
}

# AWS Load Balancer Controller — required for the Helm ingress with TLS.
resource "aws_iam_role" "lb_controller" {
  name = "${var.cluster_name}-lb-controller"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Federated = module.eks.oidc_provider_arn
      }
      Action = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${module.eks.oidc_provider}:aud" = "sts.amazonaws.com"
          "${module.eks.oidc_provider}:sub" = "system:serviceaccount:kube-system:aws-load-balancer-controller"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "lb_controller" {
  role       = aws_iam_role.lb_controller.name
  policy_arn = "arn:aws:iam::aws:policy/ElasticLoadBalancingFullAccess"
}

# NOTE: the AWS Load Balancer Controller is NOT an EKS-managed addon — it is
# installed via Helm after cluster creation (see docs/deployment.md →
# "Cluster add-ons"). The IAM role above is what the controller's service
# account assumes via IRSA.
#
#   helm repo add eks https://aws.github.io/eks-charts
#   helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
#     -n kube-system \
#     --set clusterName=${var.cluster_name} \
#     --set serviceAccount.create=true \
#     --set serviceAccount.name=aws-load-balancer-controller \
#     --set serviceAccount.annotations.eks\.amazonaws\.com/role-arn=${aws_iam_role.lb_controller.arn}

# ---------------------------------------------------------------------------
# Container registry — one ECR repository per deployable image.
# ---------------------------------------------------------------------------
locals {
  images = [
    "ehim/api-gateway",
    "ehim/web",
    "ehim/identity-service",
    "ehim/member-service",
    "ehim/provider-service",
    "ehim/product-service",
    "ehim/quote-service",
    "ehim/coverage-service",
    "ehim/claims-service",
    "ehim/payments-service",
    "ehim/finance-service",
    "ehim/agent-service",
  ]
}

resource "aws_ecr_repository" "service" {
  for_each = toset(local.images)

  name                 = each.value
  image_tag_mutability = "IMMUTABLE"
  force_delete         = var.environment != "prod"

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecr_lifecycle_policy" "service" {
  for_each   = toset(local.images)
  repository = each.value

  depends_on = [aws_ecr_repository.service]

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Expire untagged images after 7 days"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 7
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep only the 20 most recent images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 20
        }
        action = { type = "expire" }
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# Redis — ElastiCache replication group for rate limiting, catalogue cache,
# and ephemeral session data.
# ---------------------------------------------------------------------------
resource "aws_elasticache_subnet_group" "redis" {
  name       = "${var.cluster_name}-redis"
  subnet_ids = module.vpc.private_subnets
}

resource "aws_elasticache_parameter_group" "redis" {
  name   = "${var.cluster_name}-redis7"
  family = "redis7"
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id = "${var.cluster_name}-redis"
  description          = "ehim shared cache / rate-limit store"

  engine               = "redis"
  engine_version       = "7.1"
  node_type            = var.redis_node_type
  num_cache_clusters   = var.environment == "prod" ? 2 : 1
  port                 = 6379
  parameter_group_name = aws_elasticache_parameter_group.redis.name
  subnet_group_name    = aws_elasticache_subnet_group.redis.name

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  automatic_failover_enabled = var.environment == "prod"
  multi_az_enabled           = var.environment == "prod"

  security_group_ids = [aws_security_group.redis.id]
}

resource "aws_security_group" "redis" {
  name        = "${var.cluster_name}-redis"
  description = "ElastiCache Redis - cluster pods only"
  vpc_id      = module.vpc.vpc_id

  ingress {
    description     = "Redis from EKS node security group"
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [module.eks.node_security_group_id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ---------------------------------------------------------------------------
# S3 — private bucket for claims document storage (S3_* env vars in
# claims-service point here; access is brokered by the service).
# ---------------------------------------------------------------------------
resource "aws_s3_bucket" "documents" {
  bucket = var.documents_bucket_name
}

resource "aws_s3_bucket_versioning" "documents" {
  bucket = aws_s3_bucket.documents.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "documents" {
  bucket = aws_s3_bucket.documents.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  rule {
    id     = "expire-noncurrent-versions"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 90
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

# Grants the EKS workload identity / node role object access. For production
# prefer IRSA: create a dedicated IAM role for claims-service with this
# policy and annotate the service account.
resource "aws_iam_role_policy" "documents_access" {
  name = "${var.cluster_name}-documents-s3"
  role = module.eks.eks_managed_node_groups["default"].iam_role_name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:PutObject",
          "s3:GetObject",
          "s3:DeleteObject",
          "s3:ListBucket",
        ]
        Resource = [
          aws_s3_bucket.documents.arn,
          "${aws_s3_bucket.documents.arn}/*",
        ]
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# RDS PostgreSQL — relational store for the finance ledger domain
# (double-entry bookkeeping). MongoDB remains the system of record for
# document/operational stores; see docs/adr/0001.
# ---------------------------------------------------------------------------
resource "aws_db_subnet_group" "postgres" {
  name       = "${var.cluster_name}-postgres"
  subnet_ids = module.vpc.private_subnets
}

resource "aws_security_group" "postgres" {
  name        = "${var.cluster_name}-postgres"
  description = "RDS PostgreSQL - EKS nodes only"
  vpc_id      = module.vpc.vpc_id

  ingress {
    description     = "Postgres from EKS node security group"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [module.eks.node_security_group_id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "random_password" "postgres" {
  length  = 32
  special = false
}

resource "aws_db_instance" "postgres" {
  identifier = "${var.cluster_name}-postgres"

  engine         = "postgres"
  engine_version = "17"
  # db.t4g.micro + 20GB stays inside the AWS free tier (750h/mo, 20GB) for
  # non-prod; prod gets a larger instance and storage headroom.
  instance_class = var.environment == "prod" ? "db.t4g.medium" : "db.t4g.micro"

  allocated_storage     = var.environment == "prod" ? 50 : 20
  max_allocated_storage = var.environment == "prod" ? 200 : 100
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = "ehim"
  username = "ehim_admin"
  password = random_password.postgres.result

  db_subnet_group_name   = aws_db_subnet_group.postgres.name
  vpc_security_group_ids = [aws_security_group.postgres.id]
  publicly_accessible    = false
  multi_az               = var.environment == "prod"

  backup_retention_period   = var.environment == "prod" ? 14 : 1
  deletion_protection       = var.environment == "prod"
  skip_final_snapshot       = var.environment != "prod"
  final_snapshot_identifier = var.environment == "prod" ? "${var.cluster_name}-postgres-final" : null

  performance_insights_enabled = var.environment == "prod"
}

# ---------------------------------------------------------------------------
# Secrets Manager — shell secret populated out-of-band; the chart's
# secretsManager.arn points services at it via @ehim/security/bootstrap.
# ---------------------------------------------------------------------------
resource "aws_secretsmanager_secret" "ehim" {
  name                    = "ehim/${var.environment}/app-secrets"
  description             = "Shared service secrets (JWT, field-encryption key, Mongo URI, provider creds)"
  recovery_window_in_days = var.environment == "prod" ? 30 : 0
}

resource "aws_secretsmanager_secret_version" "ehim" {
  secret_id = aws_secretsmanager_secret.ehim.id

  # Placeholder only — populate with aws secretsmanager put-secret-value.
  # Kept out of Terraform state values by ignoring subsequent changes.
  secret_string = jsonencode({
    MONGODB_URI          = "REPLACE_ME"
    JWT_ACCESS_SECRET    = "REPLACE_ME"
    FIELD_ENCRYPTION_KEY = "REPLACE_ME"
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ---------------------------------------------------------------------------
# ACM certificate — DNS-validated cert for the public ingress hostname.
# The AWS Load Balancer Controller requires an ACM ARN (it cannot use
# cert-manager secrets), so values-prod.yaml wires this via the
# alb.ingress.kubernetes.io/certificate-arn annotation at deploy time.
#
# Set domain_name to enable. If route53_zone_id is also set, validation
# records are created automatically; otherwise terraform outputs them for
# manual DNS creation.
# ---------------------------------------------------------------------------
resource "aws_acm_certificate" "ehim" {
  count = var.domain_name != "" ? 1 : 0

  domain_name       = var.domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "cert_validation" {
  for_each = var.domain_name != "" && var.route53_zone_id != "" ? {
    for dvo in aws_acm_certificate.ehim[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      record = dvo.resource_record_value
      type   = dvo.resource_record_type
    }
  } : {}

  allow_overwrite = true
  name            = each.value.name
  records         = [each.value.record]
  ttl             = 60
  type            = each.value.type
  zone_id         = var.route53_zone_id
}

resource "aws_acm_certificate_validation" "ehim" {
  count = var.domain_name != "" && var.route53_zone_id != "" ? 1 : 0

  certificate_arn         = aws_acm_certificate.ehim[0].arn
  validation_record_fqdns = [for record in aws_route53_record.cert_validation : record.fqdn]
}

# ---------------------------------------------------------------------------
# Cluster access — grant the deploying IAM identity cluster-admin so
# kubectl/helm work without manual access-entry setup.
# ---------------------------------------------------------------------------
data "aws_caller_identity" "current" {}

data "aws_iam_user" "deployer" {
  user_name = element(split("/", data.aws_caller_identity.current.arn), 1)
}

resource "aws_eks_access_entry" "deployer" {
  cluster_name  = module.eks.cluster_name
  principal_arn = data.aws_iam_user.deployer.arn
  type          = "STANDARD"
}

resource "aws_eks_access_policy_association" "deployer_admin" {
  cluster_name  = module.eks.cluster_name
  principal_arn = data.aws_iam_user.deployer.arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"

  access_scope {
    type = "cluster"
  }

  depends_on = [aws_eks_access_entry.deployer]
}
