# Contributing to TareBench

A useful contribution makes a scale problem reproducible. A small failing fixture with one clear expected outcome is an excellent starting point. You can help without owning hardware.

## Choose a task

- **No hardware needed** — add a minimal synthetic case for a parser behavior, correct a protocol citation or improve a confusing instruction.
- **With hardware** — follow the [field checklist](docs/scale-checklist.md). Keep observations for one exact device and software build together.
- **With another checkout app** — run the [external comparison](docs/integration.md) and reduce a disagreement to a small case. Document the version and mapping of states.

Use the appropriate issue template. Discuss broader protocol additions before writing a driver. Report synthetic results as simulated even when every check passes. Do not submit private customer data, serial numbers, credentials, logos, proprietary code, whole vendor manuals or unlicensed captures.

## Local checks

Start in the repository root. No dependency installation is needed.

```sh
node tools/build.mjs
node --test
node bin/tarebench.mjs verify
python3 -m unittest discover -s tests
```

Node.js 20 or newer runs the application tests. Python 3.10 or newer runs the optional interop checks, which also invoke Node. On Windows use `py -3` if needed.

For browser changes, start a loopback server from this folder only.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the browser checks](http://127.0.0.1:8000/tests/browser.html) and wait for the summary. This page exercises the application in a same-origin frame, including synthetic file imports and multiple viewport sizes. Then open [the built lab](http://127.0.0.1:8000/TareBench.html) and try a custom case. Stop the server with Ctrl+C. The listener checks use an in-memory stand-in when the browser exposes the serial API. The hardware picker is never needed. The offline app itself also works directly as a file. The browser checks need the loopback server.

The optional CI runner installs a pinned Playwright version inside the job. The interactive browser test page remains dependency-free. See the [platform review steps](docs/release.md) for the configured matrix.

## Good first investigations

- Reproduce an offline or timeout bug using **Try faulty app**. Explain which app decision disagrees and why it matters.
- Take a small custom case and split a message into two steps. Record the expected partial state and check both sides of the timeout boundary.
- Run the same test case through another parser. Share just the smallest synthetic difference and the mapping between the two sets of states.

## Change checklist

1. For a parser change, add an independently labelled fixture. Reference a public document and section or describe how a consented, redacted sample was obtained.
2. Cover malformed, truncated and partial input alongside valid data. Specify the correct unit, stability and behavior on silence. Keep new built-in cases at the end so earlier case numbers remain stable.
3. Edit `src` or `web`. Regenerate `TareBench.html` with the build script. The browser bundle supports this repository’s single-line named imports only. Update the suite counts, examples and related tests if the catalogue changes.
4. Include the test commands, outcomes, remaining uncertainties and any use of assistance you want reviewers to know about. Do not claim an untested platform passes.
5. Keep the diff focused and review what you are sharing. For a vulnerability involving private data, use a private reporting route offered by the project host when available. Keep identifying or sensitive details out of public issues.

The offline app is designed for local inspection. Please preserve explicit permission before opening a serial port, the read-only boundary and the absence of analytics.
