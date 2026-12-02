# PR verification

[PR CI](../.github/workflows/pr-ci.yml) installs the locked workspace, prepares Chromium for browser tests, checks the plugin, and creates a local archive. [Workflow parity](../.github/workflows/workflow-parity.yml) checks the plugin on Ubuntu and Windows.

Run the same plugin commands locally with the tool versions in [package.json](../package.json). See [testing](testing.md) for what the checks establish.
