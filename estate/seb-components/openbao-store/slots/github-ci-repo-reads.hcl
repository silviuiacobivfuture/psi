# The read-only deploy key on SEB's repository (secret/platform/github/seb-read, a deploy key of
# its own for psi): the automatic take of SEB (seb-follow.yml) reads SEB's release tags and history
# with it, and builds each release from its tag (estate/seb-follow.conf release-source = tag).
path "secret/data/platform/github/seb-read" { capabilities=["read"] }
