import { t } from '../core/i18n';
import { SETTINGS_TROUGH_STROKE } from './settingsPalette';

/**
 * Pure helpers for SettingsScene toggle rows — the side-label copy
 * and colour shown next to the thumb track. Pinned here so a future
 * change to the "on" / "off" wording (or palette) is a single edit.
 */

export interface ToggleStateDisplay {
  /** Localised "on" / "off" string shown to the right of the track. */
  text: string;
  /** Hex colour string for the side label. */
  color: string;
}

/** Pale green. On a phone it is drawn on the green track, so it needs 4.5:1 there. */
export const TOGGLE_ON_LABEL_COLOR = '#c4e8b8';
/** Pale lilac grey, readable on the plum track. */
export const TOGGLE_OFF_LABEL_COLOR = '#b8a8b8';

export function toggleStateDisplay(isOn: boolean): ToggleStateDisplay {
  return isOn
    ? { text: t('ui.settings.on'), color: TOGGLE_ON_LABEL_COLOR }
    : { text: t('ui.settings.off'), color: TOGGLE_OFF_LABEL_COLOR };
}

// ── Track + thumb palette ────────────────────────────────────────────
//
// The track-and-sliding-thumb toggle switch has three colour pairs
// keyed on on/off state: track fill, track border, thumb fill. The
// label colours above already cover the text next to the track.

export interface ToggleTrackStyle {
  trackFill: number;
  trackBorder: number;
  thumbFill: number;
}

export const TOGGLE_TRACK_ON: ToggleTrackStyle = {
  trackFill: 0x2d6a3e,
  trackBorder: 0x4a9a5e,
  thumbFill: 0x99cc88,
};

export const TOGGLE_TRACK_OFF: ToggleTrackStyle = {
  trackFill: 0x3a3148,
  trackBorder: SETTINGS_TROUGH_STROKE,
  thumbFill: 0x8a7a9a,
};

export function resolveToggleTrackStyle(isOn: boolean): ToggleTrackStyle {
  return isOn ? TOGGLE_TRACK_ON : TOGGLE_TRACK_OFF;
}
