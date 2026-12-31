# State is in R2. AWS_ENDPOINT_URL_S3 and the access keys come from Doppler.
terraform {
  backend "s3" {
    bucket                      = "opentofu"
    key                         = "cloudflare/terraform.tfstate"
    region                      = "auto"
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
    use_path_style              = true
    use_lockfile                = true
  }
}
