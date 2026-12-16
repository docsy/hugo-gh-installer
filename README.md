# hugo-gh-installer

Installs a named version of [Hugo][] by fetching it from Hugo's GitHub releases.

```sh
hugo-gh-installer VERS [-d DIR]
hugo-gh-installer --uninstall [-d DIR]
```

- _`VERS`_ is the Hugo version, as `X.Y.Z`: 0.103.0 or later, the releases whose
  archives are named as today's are.
- _`DIR`_ is the binary's folder, named with `-d` or, in full, `--dest`. Without
  the flag, that is `node_modules/.bin` under the current folder, which puts
  `hugo` on the `PATH` of the project's npm scripts.

The command gets the archive that the release has for the system it runs on, and
checks it against its SHA-256 in the release's checksums file. It then puts
Hugo's own binary in the folder, in place of an earlier one, and prints the
binary's path.

With `--uninstall`, the command removes Hugo's binary from the folder and prints
its path. Where the folder has none, it says so on standard error, and succeeds.
With none in the default folder, the project's npm scripts run the next `hugo`
on their `PATH`, if any.

Add the package to a project as a dev dependency:

```sh
npm install --save-dev --save-exact @docsy/hugo-gh-installer
```

In an npm script, call the command by its name. In a shell, call it through
`npx --no`, by the package's name, where _`ARGS`_ are the arguments above:

```sh
npx --no -- @docsy/hugo-gh-installer ARGS
```

With `--no`, npx never installs the package: it runs a copy that is already
installed, or the call fails.

Installing Hugo needs the system's `tar` (and `pkgutil` on macOS), and the
package supports Node.js 26 or later.

[Hugo]: https://gohugo.io
