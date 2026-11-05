# Plans and applies the egress configuration against a mocked AWS provider, so
# these run offline, with no AWS credentials. The mocked lookups stand in for
# what the network configuration creates.

mock_provider "aws" {
  mock_data "aws_route_table" {
    defaults = {
      id = "rtb-0123456789abcdef0"
    }
  }

  mock_data "aws_subnets" {
    defaults = {
      ids = ["subnet-0000000000000000b", "subnet-0000000000000000a"]
    }
  }

  mock_data "aws_vpc" {
    defaults = {
      id = "vpc-0123456789abcdef0"
    }
  }

  mock_resource "aws_eip" {
    defaults = {
      id        = "eipalloc-0123456789abcdef0"
      public_ip = "203.0.113.10"
    }
  }

  mock_resource "aws_nat_gateway" {
    defaults = {
      id = "nat-0123456789abcdef0"
    }
  }
}

variables {
  aws_account_id   = "123456789012"
  environment      = "dev"
  region           = "us-east-1"
  state_bucket     = "b2c-starter-dev-opentofu-state-123456789012"
  state_passphrase = "a-test-passphrase-of-adequate-length"
}

# A rename in the network configuration can't fail these, since its resources are
# mocked, so this pins the names they're looked up by.
run "looks_up_the_network_by_name" {
  command = plan

  assert {
    condition     = data.aws_vpc.main.tags.Name == "b2c-starter-dev"
    error_message = "The VPC should be looked up by the name that the network configuration gives it."
  }

  assert {
    condition     = data.aws_route_table.private.tags.Name == "b2c-starter-dev-private"
    error_message = "The private route table should be looked up by the name that the network configuration gives it."
  }

  assert {
    condition     = data.aws_subnets.public.tags.Tier == "public"
    error_message = "The public subnets should be looked up by their tier."
  }
}

# The cost alerts look for the NAT gateway by this name.
run "names_the_nat_gateway_for_the_environment" {
  command = plan

  assert {
    condition     = aws_nat_gateway.main.tags.Name == "b2c-starter-dev"
    error_message = "The NAT gateway should be named for the environment, so that the cost alerts can find it."
  }
}

run "routes_the_private_subnets_through_one_nat_gateway" {
  command = apply

  assert {
    condition     = aws_nat_gateway.main.subnet_id == "subnet-0000000000000000a"
    error_message = "The NAT gateway should be in the first of the public subnets, in sorted order, so that it stays in one place."
  }

  assert {
    condition     = aws_nat_gateway.main.allocation_id == "eipalloc-0123456789abcdef0"
    error_message = "The NAT gateway should use its own Elastic IP address."
  }

  assert {
    condition = (
      aws_route.private_internet.destination_cidr_block == "0.0.0.0/0"
      && aws_route.private_internet.nat_gateway_id == "nat-0123456789abcdef0"
      && aws_route.private_internet.route_table_id == "rtb-0123456789abcdef0"
    )
    error_message = "The private route table should send traffic for the internet through the NAT gateway."
  }
}

run "outputs_the_nat_gateways_public_ip" {
  command = apply

  assert {
    condition     = output.nat_public_ip == "203.0.113.10"
    error_message = "The NAT gateway's public IP address should be an output, for allowlisting."
  }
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
