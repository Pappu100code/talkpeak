'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('flowbar', {
  onStart: (cb) => ipcRenderer.on('flowbar:start', (_e, opts) => cb(opts || {})),
  onStop: (cb) => ipcRenderer.on('flowbar:stop', () => cb()),
  onCancel: (cb) => ipcRenderer.on('flowbar:cancel', () => cb()),
  onState: (cb) => ipcRenderer.on('flowbar:state', (_e, state) => cb(state || {})),
  onAppearance: (cb) => ipcRenderer.on('flowbar:appearance', (_e, a) => cb(a || {})),
  onDemo: (cb) => ipcRenderer.on('flowbar:demo', (_e, d) => cb(d || {})),
  onSound: (cb) => ipcRenderer.on('flowbar:sound', (_e, s) => cb(s || {})),
  onRewritten: (cb) => ipcRenderer.on('flowbar:rewritten', (_e, r) => cb(r || {})),
  rewrite: (action) => ipcRenderer.send('flowbar:rewrite', action),
  sendAudio: (payload) => ipcRenderer.send('flowbar:audio', payload),
  error: (message) => ipcRenderer.send('flowbar:error', message),
  click: () => ipcRenderer.send('flowbar:click'),
  cancel: () => ipcRenderer.send('flowbar:cancel'),
  copy: (text) => ipcRenderer.send('flowbar:copy', text),
  resultDone: () => ipcRenderer.send('flowbar:resultDone'),
  hitAreas: (rects) => ipcRenderer.send('flowbar:hitAreas', rects),
});
