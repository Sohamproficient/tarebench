# Review and release TareBench

The simulation tools can be reviewed on a computer with no scale attached. Keep any compatibility claim tied to a specific device, operating system, driver, port configuration and application version.

## Review the source

1. Start with a clean checkout or extracted source archive. Include dotfiles such as `.github`, `.gitattributes` and `.gitignore`. Keep captures, test reports, credentials, generated site files, archives and local notes outside the repository.
2. Confirm that the version in `package.json` matches `src/scale.mjs`. Review the license, changes and attribution. Run `npm pack --dry-run` to review the package allowlist. Build with `npm pack` outside the release directory or set `--pack-destination` to a clean directory. Install the archive in a fresh project, test the CLI and import the public module. Attach the tested tarball alongside the offline app. This process does not publish to the npm registry.
3. Run the checks below before generating the final distribution. On Windows substitute `py -3` for `python3` if needed.

```sh
node --test
node bin/tarebench.mjs verify
python3 -m unittest discover -s tests
node tools/build.mjs
node tools/site.mjs
```

The Node suite checks that the committed offline file is reproducible. The 20 built-in cases should pass 100 checks. On POSIX systems the Python suite also connects the CLI to a local pseudo-terminal. Those three tests skip when POSIX pseudo-terminals are unavailable. This is virtual transport coverage only.

Run the [browser checks](../CONTRIBUTING.md) and inspect the actual distribution. Save any work in your browser before refreshing.

| Review action | Expected result |
| --- | --- |
| Open the standalone HTML offline | Replay lab starts without a port prompt. Run all 20 passes. |
| Open `dist/index.html` | The six-move demo opens first. The video, transcript and offline download links resolve relative to the site. |
| Record the sample item twice, then unplug | One ₹100 line remains. The live weight clears. |
| Choose Catch a checkout bug | The supplied faulty app matches four of five steps. Its failing decision appears at 200 ms. The corrected example matches all five. |
| Open `dist/index.html#cart` and select Replay fix | The simulated ₹84 undercharge disappears. The corrected example matches 13 of 13 steps. |
| Compare quantities without amounts | Only quantity and write coverage is reported. Both `cart-check --amounts` and the `cart-bill` action reject that file. |
| Try a deliberate error | The second step fails at 300 ms. Comparison against this case is unavailable. |
| Save a virtual case and reopen it | The timestamps, state and exact grams agree. Basket actions stay separate. |
| Select a custom case, then Run all 20 | The case stays selected. Save results includes the built-in cases only. |
| Seek to a reading and resume at 2× | Playback starts from that step. The signal time and decision still agree with the log. |
| Search for 02, press Enter and compare the faulty example | The app matches 4 of 5. The reference passes 5 of 5. |

## Platform checks

[Core checks](../.github/workflows/ci.yml) are configured for Linux, Windows and macOS. [Browser checks](../.github/workflows/browsers.yml) pair Firefox with Linux, Chromium with Windows and WebKit with macOS. The browser workflow installs Playwright only in the job. These checks run on pushes and pull requests once Actions is enabled. Read the results for the commit you intend to release. A configured job is not a test result.

For a local browser review, record the OS build, browser version, window width and any failing step. Try both keyboard and touch or pointer input. Verify the standalone file and hosted entry point separately. Browser engine automation does not verify branded browsers, physical mobile devices or serial drivers.

## Optional static hosting

`node tools/site.mjs` only prepares files locally. It uses a fixed list of five public files and stops if it finds unrelated content in the output directory. The site includes the introductory video, a plain-text transcript, the software and font notices in one license file and both HTML entry points. It can be hosted from a subdirectory.

For a repository using GitHub Pages, select GitHub Actions as the Pages source. Review the default branch and check its test runs. When ready to publish, run **Publish the TareBench demo** on the default branch with its confirmation box selected. The [manual workflow](../.github/workflows/pages.yml) uploads the contents of `dist/`. It has no push or pull request trigger. See [GitHub’s custom Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

After publication, check the actual site link from the deployment, then add that verified URL to the repository description and README. Open the site in a fresh session. Test the demo, transcript, video and HTML download. A link to the source file in a repository opens a file view, so keep the download instructions.

## Label checks

Open the offline file and the hosted `#barcode` entry. Check the two readings of `2023456002341`, swap the rules, then anchor them. Save a test SVG and inspect print preview. Confirm the installed Node package contains `examples/ospos.mjs`, `docs/ospos.md` and `docs/ospos-labels.svg`. Run `node node_modules/tarebench/examples/ospos.mjs --labels` from the fresh install.

## Release assets

Tag the exact tested commit. Include the offline HTML and optionally the static demo archive and video as release assets. Describe the supported wire profiles, the test environment and the remaining hardware limits. Review any changes to the recorded counts or example amounts against the walkthrough and transcript before reusing the video.

If a hosted change fails, rerun a reviewed revision through the normal release process. Do not describe a model as supported on the strength of a simulated trace. Use the [field checklist](scale-checklist.md) to gather independent evidence.
