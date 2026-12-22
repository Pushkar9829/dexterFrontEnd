// Voice typing for every remark box (UAT 05.12.2026, app p3: "Google Voice Typing (Google Mic) on every Remark").
// In the Android app it uses the native Google speech dialog (@capacitor-community/speech-recognition, popup mode);
// in a browser it falls back to the Web Speech API. Language: English (India) or Hindi, remembered on the phone.
import { useEffect, useRef, useState } from 'react'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type VoiceLang = 'en-IN' | 'hi-IN'
const LANG_KEY = 'dx.voiceLang'
export const getVoiceLang = (): VoiceLang => {
  try {
    return localStorage.getItem(LANG_KEY) === 'hi-IN' ? 'hi-IN' : 'en-IN'
  } catch {
    return 'en-IN'
  }
}
export const setVoiceLang = (l: VoiceLang) => {
  try {
    localStorage.setItem(LANG_KEY, l)
  } catch {
    /* ignore */
  }
}

const nativeSpeech = (): any => {
  const cap = (globalThis as any).Capacitor
  return cap?.isNativePlatform?.() ? cap?.Plugins?.SpeechRecognition : null
}
const webSpeech = (): any =>
  typeof window === 'undefined' ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null

/** `onText` gets each recognised phrase; `onError` a message to show. `toggle` starts / stops listening. */
export function useVoiceTyping(onText: (t: string) => void, onError: (msg: string) => void) {
  const [listening, setListening] = useState(false)
  const [lang, setLangState] = useState<VoiceLang>(getVoiceLang)
  const rec = useRef<any>(null)
  const cb = useRef({ onText, onError })
  cb.current = { onText, onError }
  const stopAll = () => {
    try {
      rec.current?.stop()
    } catch {
      /* ignore */
    }
    try {
      nativeSpeech()?.stop?.()
    } catch {
      /* ignore */
    }
  }
  useEffect(() => () => stopAll(), [])

  const setLang = (l: VoiceLang) => {
    setVoiceLang(l)
    setLangState(l)
  }

  const startNative = async (sr: any) => {
    try {
      const perm = await sr.requestPermissions?.()
      if (perm && perm.speechRecognition && perm.speechRecognition !== 'granted')
        return cb.current.onError('Microphone access was denied. Allow the microphone for Dexter in phone settings.')
      const avail = await sr.available?.()
      if (avail && avail.available === false)
        return cb.current.onError('Google voice typing is not available on this phone. Please type the remark.')
      setListening(true)
      const res = await sr.start({
        language: lang,
        maxResults: 1,
        prompt: lang === 'hi-IN' ? 'अपनी टिप्पणी बोलें' : 'Speak your remark',
        partialResults: false,
        popup: true,
      })
      const t = res?.matches?.[0]
      if (t) cb.current.onText(t)
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e ?? '')
      if (m && !/cancel|no match|didn.t understand|no speech/i.test(m))
        cb.current.onError('Voice typing stopped. Please try again or type the remark.')
    } finally {
      setListening(false)
    }
  }

  const toggle = () => {
    if (listening) {
      stopAll()
      setListening(false)
      return
    }
    const sr = nativeSpeech()
    if (sr) return void startNative(sr)
    const SR = webSpeech()
    if (!SR) return cb.current.onError('Voice typing is not available here. Please type the remark.')
    try {
      const r = new SR()
      rec.current = r
      r.continuous = false
      r.interimResults = false
      r.lang = lang
      r.onstart = () => setListening(true)
      r.onresult = (e: any) => {
        const t = e.results?.[0]?.[0]?.transcript
        if (t) cb.current.onText(t)
      }
      r.onerror = (e: any) => {
        setListening(false)
        if (e.error === 'not-allowed') cb.current.onError('Microphone access was denied. Allow the microphone in your settings.')
      }
      r.onend = () => setListening(false)
      r.start()
    } catch {
      setListening(false)
    }
  }
  return { listening, toggle, lang, setLang }
}
