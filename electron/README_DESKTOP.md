# Arrow Target Score desktop app

This package builds a desktop app from the local web app.

## Requirements

- Node.js
- npm or yarn

## Setup

1. Move into the electron folder:
   `cd electron`

2. Install dependencies:
   `npm install`

3. Copy the web app files:
   `bash build.sh`

## Run locally

- Start your local PHP server from the project root, for example:
  `php -S 127.0.0.1:8080`
- Then run:
  `npm start`

## Build installer

Run build.sh again when ready. It creates installers in `electron/release`.

For macOS:
- `Arrow Target Score.dmg`

For Windows:
- `Arrow Target Score Setup.exe`

## Notes

The app loads the local web app when you run it from source.
When packaged, it loads the bundled index.html and web files.
