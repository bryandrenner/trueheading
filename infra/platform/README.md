# Platform

The environment's ECS cluster on Fargate, an ECR repository for each deployable, and the load balancer that every host under the base domain shares. The load balancer redirects HTTP to HTTPS, serves the [dns](../dns) configuration's certificate, and answers any host without a rule of its own with a `404`. A WAF web ACL, in [web_acl.tf](web_acl.tf), limits how many requests each IP address may make to any host, and answers an address over the limit with a `429`. The limit is `rate_limit_per_ip`, in [variables.tf](variables.tf). Alias records point the base domain and its subdomains at it.

An internal load balancer, in the private subnets, is reachable only from inside the VPC. The environment's own hosts, such as the web client's BFF, call the API through it, at the `internal_load_balancer_dns_name` output. It's in [load_balancer.tf](load_balancer.tf), beside the public one, which says why it's separate.

Each deployable has a file of its own, such as [public_website.tf](public_website.tf) or [api.tf](api.tf), with its ECS service, its task definition's shape, its listener rule and target group, its security group, its task execution role, and its log group. The [deploy workflow](../../.github/workflows/deploy.yml) rolls out each commit's image by registering a revision of the task definition, so the service ignores later changes to it here.

To add a deployable, add its Nx project's name to `deployables` in [locals.tf](locals.tf). The deploy workflow finds its resources by name, so name them as `public_website.tf` does. Its task execution role's name must end in `-task-execution`, the only roles the deploy role may pass to ECS.

An operator applies it from their workstation, after [network](../network), with one `.tfvars` file per environment, such as [dev.tfvars](dev.tfvars). See [docs/infrastructure.md](../../docs/infrastructure.md) for the steps.
