# Stratovell in Claude: install notes during the address migration

These notes sit outside the plugin package, so the delivered zips stay exactly as released. The plugin's own
instructions are in [stratovell/README.md](stratovell/README.md).

## If Claude lists two Stratovell entries

While Stratovell moves to its new address, Claude can list two Stratovell entries with the same tools:

| Entry | Address |
| --- | --- |
| Plugin 0.1.0 or 0.1.1, or the custom connector added from Stratovell AI before the move | `https://atlas-proposal-engine.vercel.app/api/mcp` |
| Plugin 0.1.2 | `https://stratovell.vercel.app/api/mcp` |

A connection belongs to the address it was made at, and each address keeps its own saved work in your browser.

1. **Keep the entry whose address matches the Stratovell site where your work is saved.** Stratovell AI shows that
   address under **How to connect Claude**. New work should use `https://stratovell.vercel.app` and plugin 0.1.2.
2. **Remove the other entry in Claude:**
   - a custom connector: [claude.ai/customize/connectors](https://claude.ai/customize/connectors), open the Stratovell
     entry with the other address and remove it;
   - a plugin: [claude.ai/customize/plugins](https://claude.ai/customize/plugins), open the other Stratovell plugin and
     remove it.
3. A share made through the removed entry stays until it expires (24 hours) or you choose **Stop sharing** for it on
   the site where you made it. Removing the entry in Claude doesn't change your work in Stratovell.

If you use both sites, keep both entries: each works only with its own address.

## Moving to plugin 0.1.3, and back to 0.1.2

Plugin 0.1.3 adds the preflight (`check_allocation`) to the skill. It needs a Stratovell release whose connector lists
`check_allocation`. **Production doesn't list it yet**, so keep 0.1.2 until that release is live. Both versions use the
same address, `https://stratovell.vercel.app/api/mcp`, so moving between them doesn't change where your work is saved.

| Zip | sha256 |
| --- | --- |
| `stratovell-plugin-0.1.3.zip` | `359082f17a349c7e3d2107bb4fd20d3db4c2f12772d361984efebc8885939f05` |
| `stratovell-plugin-0.1.2.zip` (rollback) | `d8aeeecf591b07fb0e66a1eb29cb58446b0c4005971104344910018bd00d731d` |

Before handing 0.1.3 to anyone, check it against the deployment it will be used with (fictional data only):

```bash
ORIGIN=<site> STATE=<Playwright storage state holding a fictional engagement> node live-check.cjs upload/stratovell-plugin-0.1.3.zip upload/stratovell-plugin-0.1.2.zip
```

It must report "compatible with this deployment" for 0.1.3.

**Upgrade (0.1.2 → 0.1.3):**

1. In Claude, open [claude.ai/customize/plugins](https://claude.ai/customize/plugins), open the Stratovell plugin and
   remove it.
2. Choose **Add**, then **Upload plugin**, and select `stratovell-plugin-0.1.3.zip`.
3. Choose **Connect** next to Stratovell, and share again from Stratovell's consent page in the same browser.

**Rollback (0.1.3 → 0.1.2):** the same three steps with `stratovell-plugin-0.1.2.zip`. Rollback is needed only if 0.1.3
misbehaves, or if the Stratovell release is rolled back to one without `check_allocation`. On such a server 0.1.3
still works: its skill skips the check and returns the decision directly.

Removing the plugin doesn't end a share. Choose **Stop sharing** in Stratovell, or let the share expire after 24
hours. Your work and approved versions in Stratovell are unaffected.
