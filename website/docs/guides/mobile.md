# Mobile

The interface is responsive and works in mobile browsers.

## Layout

- On small screens the left sidebar collapses into a **drawer** opened from the menu button.
- The file tree, tabs and dialogs adapt to narrow widths; touch targets are sized for fingers.
- The editor defaults to a lighter view below the desktop breakpoint.

## Install as an app

Web Note ships a web app manifest, so you can add it to your home screen from the browser menu. It then opens without browser chrome.

## Practical tips

- The drawer closes when you pick a file or a library.
- Dialogs trap focus and close with Escape (the drawer only closes after an open dialog).
- Long notes scroll inside the editor; the app shell stays fixed.

## Limitations

- Real-time collaboration and websocket updates are not implemented; data refreshes by polling or navigation.
