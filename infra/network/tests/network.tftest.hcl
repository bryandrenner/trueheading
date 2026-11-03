# Plans and applies the network configuration against a mocked AWS provider, so
# these run offline, with no AWS credentials.

mock_provider "aws" {
  mock_resource "aws_eip" {
    defaults = {
      id        = "eipalloc-0123456789abcdef0"
      public_ip = "203.0.113.10"
    }
  }

  mock_resource "aws_internet_gateway" {
    defaults = {
      id = "igw-0123456789abcdef0"
    }
  }

  mock_resource "aws_nat_gateway" {
    defaults = {
      id = "nat-0123456789abcdef0"
    }
  }

  mock_resource "aws_route_table" {
    defaults = {
      id = "rtb-0123456789abcdef0"
    }
  }

  mock_resource "aws_vpc" {
    defaults = {
      id = "vpc-0123456789abcdef0"
    }
  }
}

variables {
  availability_zones = ["us-east-1a", "us-east-1b"]
  aws_account_id     = "123456789012"
  environment        = "dev"
  region             = "us-east-1"
  state_bucket       = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase   = "a-test-passphrase-of-adequate-length"
  vpc_cidr           = "10.0.0.0/16"
}

run "names_the_vpc_for_the_environment" {
  command = plan

  assert {
    condition     = aws_vpc.main.tags.Name == "b2c-starter-dev"
    error_message = "The VPC should be named for the environment, so the other configurations can look it up."
  }

  assert {
    condition     = aws_vpc.main.cidr_block == "10.0.0.0/16"
    error_message = "The VPC should use the given range."
  }

  assert {
    condition     = aws_vpc.main.enable_dns_hostnames && aws_vpc.main.enable_dns_support
    error_message = "The VPC should resolve DNS hostnames, so tasks can reach AWS's endpoints and the database."
  }
}

run "gives_each_zone_a_public_and_a_private_subnet" {
  command = plan

  assert {
    condition     = toset(keys(aws_subnet.private)) == toset(["us-east-1a", "us-east-1b"])
    error_message = "Each availability zone should have a private subnet."
  }

  assert {
    condition     = toset(keys(aws_subnet.public)) == toset(["us-east-1a", "us-east-1b"])
    error_message = "Each availability zone should have a public subnet."
  }

  assert {
    condition = alltrue(concat(
      [for zone, subnet in aws_subnet.private : subnet.availability_zone == zone && subnet.tags.Tier == "private"],
      [for zone, subnet in aws_subnet.public : subnet.availability_zone == zone && subnet.tags.Tier == "public"],
    ))
    error_message = "Each subnet should be in its zone, and tagged with its tier, so the other configurations can look it up."
  }
}

run "gives_every_subnet_its_own_range" {
  command = plan

  assert {
    condition     = [for zone in var.availability_zones : aws_subnet.private[zone].cidr_block] == ["10.0.0.0/20", "10.0.16.0/20"]
    error_message = "The private subnets should take the bottom half of the VPC's range, a sixteenth each."
  }

  assert {
    condition     = [for zone in var.availability_zones : aws_subnet.public[zone].cidr_block] == ["10.0.128.0/20", "10.0.144.0/20"]
    error_message = "The public subnets should take the top half of the VPC's range, a sixteenth each."
  }
}

run "keeps_public_ip_addresses_off_launched_resources" {
  command = plan

  assert {
    condition = alltrue([
      for subnet in concat(values(aws_subnet.private), values(aws_subnet.public)) : !subnet.map_public_ip_on_launch
    ])
    error_message = "No subnet should give what's launched in it a public IP address by default."
  }
}

run "routes_the_public_subnets_through_the_internet_gateway" {
  command = apply

  assert {
    condition     = aws_route.public_internet.destination_cidr_block == "0.0.0.0/0" && aws_route.public_internet.gateway_id == "igw-0123456789abcdef0"
    error_message = "The public route table should send traffic for the internet through the internet gateway."
  }

  assert {
    condition     = alltrue([for association in aws_route_table_association.public : association.route_table_id == aws_route_table.public.id])
    error_message = "Each public subnet should use the public route table."
  }
}

run "routes_the_private_subnets_through_one_nat_gateway" {
  command = apply

  assert {
    condition     = aws_nat_gateway.main.subnet_id == aws_subnet.public["us-east-1a"].id
    error_message = "The NAT gateway should be in the first zone's public subnet."
  }

  assert {
    condition     = aws_nat_gateway.main.allocation_id == "eipalloc-0123456789abcdef0"
    error_message = "The NAT gateway should use its own Elastic IP address."
  }

  assert {
    condition     = aws_route.private_internet.destination_cidr_block == "0.0.0.0/0" && aws_route.private_internet.nat_gateway_id == "nat-0123456789abcdef0"
    error_message = "The private route table should send traffic for the internet through the NAT gateway."
  }

  assert {
    condition     = length(aws_route_table_association.private) == 2 && alltrue([for association in aws_route_table_association.private : association.route_table_id == aws_route_table.private.id])
    error_message = "Each private subnet should use the private route table."
  }
}

run "takes_s3_downloads_off_the_nat_gateway" {
  command = apply

  assert {
    condition     = aws_vpc_endpoint.s3.vpc_endpoint_type == "Gateway" && aws_vpc_endpoint.s3.service_name == "com.amazonaws.us-east-1.s3"
    error_message = "The VPC should have a gateway endpoint for S3 in its region."
  }

  assert {
    condition     = toset(aws_vpc_endpoint.s3.route_table_ids) == toset([aws_route_table.private.id])
    error_message = "The private subnets should reach S3 through the endpoint."
  }
}

run "strips_the_default_security_groups_rules" {
  command = plan

  assert {
    condition     = length(aws_default_security_group.main.ingress) == 0 && length(aws_default_security_group.main.egress) == 0
    error_message = "The default security group should allow no traffic."
  }
}

run "outputs_the_nat_gateways_public_ip" {
  command = apply

  assert {
    condition     = output.nat_public_ip == "203.0.113.10"
    error_message = "The NAT gateway's public IP address should be an output, for allowlisting."
  }
}

run "rejects_a_single_availability_zone" {
  command = plan

  variables {
    availability_zones = ["us-east-1a"]
  }

  expect_failures = [var.availability_zones]
}

run "rejects_a_repeated_availability_zone" {
  command = plan

  variables {
    availability_zones = ["us-east-1a", "us-east-1a"]
  }

  expect_failures = [var.availability_zones]
}

run "rejects_a_vpc_range_too_small_to_divide" {
  command = plan

  variables {
    vpc_cidr = "10.0.0.0/26"
  }

  expect_failures = [var.vpc_cidr]
}

run "rejects_a_malformed_vpc_range" {
  command = plan

  variables {
    vpc_cidr = "10.0.0.0"
  }

  expect_failures = [var.vpc_cidr]
}

run "rejects_a_malformed_account_id" {
  command = plan

  variables {
    aws_account_id = "REPLACE_WITH_THE_DEV_ACCOUNT_ID"
  }

  expect_failures = [var.aws_account_id]
}

run "rejects_a_short_state_passphrase" {
  command = plan

  variables {
    state_passphrase = "too-short"
  }

  expect_failures = [var.state_passphrase]
}
