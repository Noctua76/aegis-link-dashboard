# NYRA incoming calls and live voice

Extends the approved owl/panel and page layouts. Pending cards come from the authenticated Backend inbox until the existing report acknowledgement; no five-minute cutoff. Reconnects/reloads keep exact capture/report associations. Personal seen-ID and mute keys contain no names/media/tokens. Acknowledge uses existing read/acknowledge endpoints; failed requests retain the card.

The original approved WAV is preserved unchanged. It already contains ring groups at0s and5s; full-file playback every10s preserves audible five-second spacing without overlap. One Web Lock owns audio per user/company/browser. Test Sound shares that lock and preserves mute. Browsers without Web Locks use the focused tab; device/OS audibility and autoplay still require physical validation. First native presented frame + decoded RTC stats submits an authenticated challenge receipt. Only the Backend's persisted first-view confirmation stops other users' ring; failed connections do not.

The existing viewer gains optional supervisor microphone, OFF by default, using audio-only getUserMedia after a button click. A dedicated server talk permission, Demo policy and capture capability gate the control. One floor/capture; other viewers remain connected. Stop/mute/reconnect/close releases local microphone and server floor. No administrator camera is requested. Guard content audio and NYRA sound have separate controls. Administrator conversation recording is disabled.

Stored media shows verified ready time, actual duration/audio, mode and expiry. Download uses the existing authenticated private proxy, including per-capture selection, not public links. Metadata and report remain after expiry/deletion. Existing Shift Reports4-second background refresh, filters, open details and scrolling are retained.

Deploy only after independent acceptance, coordinated Backend migration/activation then Guard and Dashboard. Current production build581 remains untouched during review. Final Android/Chrome, iPhone/Safari and two-user ALD tests are Awaiting Owner Validation.
