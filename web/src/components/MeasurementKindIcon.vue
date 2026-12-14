<script setup lang="ts">
/**
 * One line glyph per measurement kind, drawn with `currentColor`. Used bare (in the "new
 * measurement" picker, where the card's own chip supplies the circle) and wrapped in the round
 * tinted chip by MeasurementKindChip, which is what the sidebar and every other list shows since
 * the 2026-10-12 redesign.
 *
 * `size` so one glyph serves the 20 px it is drawn at in a list and the 16 px it is drawn at inside
 * a 28 px chip; the viewBox is 24 either way, so nothing about a path changes with it.
 */
withDefaults(defineProps<{ kind: string; size?: number }>(), { size: 20 })
</script>

<template>
  <svg v-if="kind === 'FFTSpectrum'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <path d="M3 21V10M9 21V6M15 21V13M21 21V3" />
  </svg>
  <!-- A rising-then-falling curve on a baseline: distortion against frequency. -->
  <svg v-else-if="kind === 'ThdVsFrequency'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3v18h18" />
    <path d="M6 15c3 0 3-7 6-7s3 5 6 5" />
  </svg>
  <!-- A curve that stays flat and then knees upward: distortion against level, up to clipping. -->
  <svg v-else-if="kind === 'ThdVsAmplitude'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3v18h18" />
    <path d="M6 17h8c2 0 3-4 4-8" />
  </svg>
  <!-- The amplitude knee again, with two tone marks standing on the baseline: a two-tone pair stepped through the levels. -->
  <svg v-else-if="kind === 'ImdVsAmplitude'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3v18h18" />
    <path d="M6 17h8c2 0 3-4 4-8" />
    <path d="M8 17v-4M11 17v-6" />
  </svg>
  <!-- A flat passband rolling off at both ends: a frequency response with its bandwidth. -->
  <svg v-else-if="kind === 'FrequencyResponse'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3v18h18" />
    <path d="M6 18c1.5 0 2-9 4-9h5c2 0 2.5 6 4 6" />
  </svg>
  <!-- The same passband shape as the chirp's, drawn as discrete points: one tone at a time. -->
  <svg v-else-if="kind === 'SteppedResponse'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3v18h18" />
    <circle cx="6.5" cy="17" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="9.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="13" cy="9" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="16.5" cy="9.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="20" cy="15" r="1.1" fill="currentColor" stroke="none" />
  </svg>
  <!-- Output impedance: an amplifier's output with a load resistor hanging on it — a source, a
       series element and the load to ground. -->
  <svg v-else-if="kind === 'OutputImpedance'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 12h3" />
    <path d="M6 12l1.5-3 3 6 3-6 3 6 1.5-3H21" />
    <path d="M18 12v3" />
    <rect x="16" y="15" width="4" height="5" />
    <path d="M18 20v2" />
  </svg>
  <!-- Monitor: a clock face beside a trace that settles onto a level -- a reading watched over time. -->
  <svg v-else-if="kind === 'Monitor'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="7" cy="7" r="4.5" />
    <path d="M7 4.5V7l1.8 1.2" />
    <path d="M3 20c3-7 6-8.5 9-8.5h9" />
    <path d="M12 15.5h9" opacity="0.55" stroke-dasharray="2 2.5" />
  </svg>
  <!-- Input-referred noise: a shorted input (a ground symbol) feeding a triangle, and a band of
       noise out of it -- what comes out of a stage with nothing going in. -->
  <svg v-else-if="kind === 'InputNoise'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 12h3" />
    <path d="M5 9v6" />
    <path d="M3.5 17h3M4.3 19h1.4" />
    <path d="M8 6v12l8-6z" />
    <path d="M16 12l1.2-2 1.2 3.5 1.2-4 1.2 4.5 1.2-2" />
  </svg>
  <!-- CMRR: two inputs (hot and cold) joined into one by a bar -- tied together and driven alike --
       feeding a differential stage, and almost nothing out of it. -->
  <svg v-else-if="kind === 'Cmrr'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 9h6M2 15h6" />
    <path d="M5 9v6" />
    <path d="M9 5v14l9-7z" />
    <path d="M18 12h4" opacity="0.4" stroke-dasharray="1.5 2" />
    <path d="M10.5 9.5h2M11.5 8.5v2M10.5 14.5h2" stroke-width="1.5" />
  </svg>
  <!-- Wow & flutter: a record turning on its spindle, over a tone whose period wanders -- the
       speed of the one written into the other. -->
  <svg v-else-if="kind === 'WowFlutter'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="8.5" r="6" />
    <circle cx="12" cy="8.5" r="1" fill="currentColor" stroke="none" />
    <path d="M12 4.5a4 4 0 0 1 4 4" opacity="0.5" stroke-width="1.5" />
    <path d="M2 20c1-2.5 2-2.5 3 0s1.6 2.5 2.6 0 2.4-2.5 3.6 0 3 2.5 4.5 0 3.5-2.5 6.3 0" />
  </svg>
  <!-- Potentiometer tracking: a knob with its pointer, over two lines that run together and then
       part -- two gangs that track until they do not. -->
  <svg v-else-if="kind === 'PotTracking'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="8" cy="8" r="5" />
    <path d="M8 8 5.5 4.5" />
    <path d="M3 17h8c3 0 5 1 10-1" />
    <path d="M3 20h8c3 0 5 1 10 3" opacity="0.55" />
  </svg>
  <!-- Crosstalk: a loud trace above, a faint one below rising towards the top at the right, and an
       arrow between them — one channel leaking into the other. -->
  <svg v-else-if="kind === 'Crosstalk'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3v18h18" />
    <path d="M6 7h14" />
    <path d="M6 18h7c2 0 3.5-1 6-4" />
    <path d="M12 9.5v4.5" />
    <path d="M10.5 12.5 12 14l1.5-1.5" />
  </svg>
  <!-- A spike with a decaying tail on a baseline: an impulse response. -->
  <!-- Impedance: a resonance peak over a baseline, which is what a driver's impedance curve looks
       like and the shape this measurement exists to show. -->
  <svg v-else-if="kind === 'Impedance'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 17h3l2-9 3 12 2-9 2 6h6" />
  </svg>
  <svg v-else-if="kind === 'ImpulseResponse'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 12h4" />
    <path d="M7 12 8.5 4 10 19l1.5-11 1.5 8 1.5-5 1.5 3.5 1.5-2L21 12" />
  </svg>
  <!-- Oscilloscope (Joost's drawing, 2026-11-20): a waveform on its baseline with the trigger
       marked and the stretch of record before it shaded — the one thing this measurement is for
       that no other kind here offers. It fell through to the plain circle until then.

       The drawing carries three colours and this carries one, which is this set's own rule: a kind
       glyph is drawn in its kind's accent wherever it appears — bare in the picker, inside a tinted
       chip in the sidebar — so a second ink would be a colour that means nothing. Depth is
       opacity instead, which survives the tint, a monochrome screenshot and 16 px. -->
  <svg v-else-if="kind === 'Oscilloscope'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 4h8v16H3z" fill="currentColor" fill-opacity="0.15" stroke="none" />
    <path d="M3 20h18" stroke-width="1.4" stroke-opacity="0.45" />
    <path d="M3 12c1.5-5 3-5 4.5 0s3 5 4.5 0 3-5 4.5 0 3 5 4.5 0" />
    <path d="M11 5.5V21" />
    <path d="M9.3 2.5h3.4L11 4.6z" fill="currentColor" />
  </svg>
  <svg v-else :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <circle cx="12" cy="12" r="9" />
  </svg>
</template>
