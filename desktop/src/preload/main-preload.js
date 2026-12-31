'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set([
  'app:info', 'app:openExternal', 'state:get', 'status:get',
  'engine:testKey', 'engine:saveKey', 'engine:getKey', 'engine:clearKey', 'engine:rewrite',
  'transcribe:part', 'transcribe:summarize', 'transcribe:save', 'backup:export', 'backup:import',
  'transcripts:list', 'transcripts:create', 'transcripts:update', 'transcripts:remove', 'transcripts:audio',
  'dictionary:list', 'dictionary:add', 'dictionary:remove',
  'snippets:list', 'snippets:save', 'snippets:remove',
  'settings:get', 'settings:set',
  'hotkeys:record', 'hotkeys:cancelRecord', 'hotkeys:set', 'hotkeys:reset', 'flowbar:preview',
  'history:list', 'history:update', 'history:fixWord', 'history:remove', 'history:clear', 'history:export',
  'clipboard:write',
  'permissions:status', 'permissions:requestMic', 'permissions:requestAccessibility',
  'update:get', 'update:install', 'update:dismiss',
]);
const EVENTS = new Set(['state:changed', 'history:changed', 'navigate', 'permissions:changed', 'hotkeys:recording', 'status', 'update:changed']);

contextBridge.exposeInMainWorld('tp', {
  async invoke(channel, ...args) {
    if (!INVOKE.has(channel)) throw new Error(`Unknown channel ${channel}`);
    const res = await ipcRenderer.invoke(channel, ...args);
    if (!res || !res.ok) {
      const err = new Error(res?.error || 'Something went wrong');
      err.code = res?.code;
      err.status = res?.status;
      throw err;
    }
    return res.data;
  },
  on(event, callback) {
    if (!EVENTS.has(event)) throw new Error(`Unknown event ${event}`);
    const listener = (_e, payload) => callback(payload);
    ipcRenderer.on(event, listener);
    return () => ipcRenderer.removeListener(event, listener);
  },
});
