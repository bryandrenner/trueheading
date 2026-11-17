# Example: Sops with age

This is one possible Sops configuration, not a requirement. The repository doesn't depend on how or where Sops encrypts and decrypts, so [configure it however you like](../../../CONTRIBUTING.md#secrets).

Problem: Store your age identity where:

- It is secured and encrypted at rest.
- Must be manually unlocked _once_.
- Automatically relocks after a duration, or on logout or sleep.
- Once unlocked, Sops may retrieve it in new Terminal sessions and LLM agent automation _without additional human interaction_.

## macOS

Solution: Store your sops age identity in a dedicated, non-login keychain.

### Benefits and risks

Benefits:

- Nothing secret is ever in plaintext on disk - the keychain file is ciphertext at rest.
- The keychain is automatically re-locked on logout (or restart).
- You unlock it once per macOS login session. After that Sops can decrypt unattended.
- Reads never trigger the GUI "allow access?" dialog — the item's ACL trusts only `/usr/bin/security`, so the **keychain lock is the sole gate**.

Risks:

While the keychain is unlocked, any process running as you can read the item by invoking `security`. That is the accepted trade for unattended automation. This is similar to calling `aws login`, after which any process running as you can invoke AWS CLI commands.

### Steps

#### Prerequisites

mise installs Sops, as [One-time workstation setup](../../../CONTRIBUTING.md#one-time-workstation-setup) describes. Install age, which this guide chooses, and mise doesn't install:

```sh
brew install age
```

#### Step 1: Configure Sops to look up age identities in keychains

Add to `.zshrc`:

```sh
export SOPS_AGE_KEY_CMD='sh -c "security find-generic-password -a \"$USER\" -s sops-age-identity -w $HOME/Library/Keychains/*$SOPS_AGE_RECIPIENT.keychain-db"'
```

#### Step 2: Create an age identity and keychain for the repository

```sh
AGE_IDENTITY=$(age-keygen | grep '^AGE-SECRET-KEY-')
RECIPIENT=$(printf '%s' "$AGE_IDENTITY" | age-keygen -y)
KEYCHAIN=b2c-starter.$RECIPIENT.keychain-db
security create-keychain $KEYCHAIN
security add-generic-password -a "$USER" -s sops-age-identity -T /usr/bin/security -w "$AGE_IDENTITY" $KEYCHAIN

# Optional: Copy the identity to paste it into a password manager
# printf '%s' "$AGE_IDENTITY" | pbcopy

unset AGE_IDENTITY

# Optional: Set the keychain to lock on sleep and relock after 10 minutes. (The
# default is lock on sleep and relock after 5 minutes.)
# security set-keychain-settings -lut 600 $KEYCHAIN
```

#### Step 3: Configure Sops to associate that identity with this repository.

In `~/.sops.yaml`:

```yaml
creation_rules:
  - path_regex: path/to/this-repo/.*
    age: age16kafw8kg9wlpltdp3yzmlvux6p7q69j88ehsdsj6enjucamg3gaszfsgfp
```

## Other OSes

TBD
