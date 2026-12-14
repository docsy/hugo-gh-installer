# hugo-gh-installer

Installs a named version of [Hugo][] by fetching it from Hugo's GitHub releases.

```sh
hugo-gh-installer VERS [-d DIR]
```

- _`VERS`_ is the Hugo version, as `X.Y.Z`: 0.103.0 or later, the releases whose
  archives are named as today's are.
- _`DIR`_ is the folder that gets the binary. Without `-d`, that is
  `node_modules/.bin` under the current folder, which puts `hugo` on the `PATH`
  of the project's npm scripts.

The command gets the archive that the release has for the system it runs on, and
checks it against its SHA-256 in the release's checksums file. It then puts
Hugo's own binary in the folder, in place of an earlier one, and prints the
binary's path.

The package is not on npm yet. Until it is, a project takes it as a dev
dependency from this repository, where _`REF`_ is a tag or a commit:

```json
"devDependencies": {
  "@docsy/hugo-gh-installer": "github:docsy/hugo-gh-installer#REF"
}
```

In an npm script, call the command by its name. In a shell, call it through
`npx --no`, by the package's name:

```sh
npx --no -- @docsy/hugo-gh-installer VERS
```

With `--no`, npx never installs the package: it runs a copy that is already
installed, or the call fails.

The command needs Node.js 24 or later, and the system's `tar`; on macOS,
`pkgutil`.

[Hugo]: https://gohugo.io
