<script setup lang="ts">
import { useAppBack } from '@mobile-core/app-back'
useAppBack()

import { useBusinessAppearance } from '@mobile-core/business-appearance'
import { SUPABASE_URL, SUPABASE_KEY } from '@/api/supabase'
// #ifdef APP && VUE3-VAPOR
import { useNativeIconFont } from '@mobile-core/native-icon-font'
useNativeIconFont()
// #endif
import { useStartupData } from '@mobile-core/startup'
import { useAuthStore } from '@/stores/auth'
import { useDictionaryStore } from '@/stores/dictionary'

useStartupData(useAuthStore, auth => useDictionaryStore().load(auth.withFreshAccess))

const appearanceAuth = useAuthStore()
useBusinessAppearance(() => appearanceAuth.session, SUPABASE_URL, SUPABASE_KEY)
// #ifdef H5
import { useAndroidWindowTheme } from '@mobile-core/android-window'
useAndroidWindowTheme()
// #endif
</script>

<style lang="scss">
@use 'sass:meta';
@use '@mobile-core/styles/business-appearance.scss' as appearance;
@use '@mobile-core/styles/global.scss' as mobile;
@use '@mobile-core/styles/workspace.scss';
@use '@mobile-core/styles/grouped-list.scss' as grouped-list;
@use '@mobile-core/styles/control-reset.scss';
@use '@mobile-core/styles/form.scss' as form;

@include mobile.apply('tms');
@include workspace.apply('driver');
@include grouped-list.styles();

page {
/* #ifndef APP && VUE3-VAPOR */
  min-height: 100%;
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
  flex: 1;
/* #endif */

  background: var(--tms-bg);
  color: var(--tms-text);
  overflow-x: hidden;
  font-family: var(--tms-font-family);
  font-weight: 400;
  font-synthesis: none;
  font-variant-numeric: tabular-nums;
  font-optical-sizing: auto;

/* #ifndef APP && VUE3-VAPOR */
  letter-spacing: 0.01em;
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
  letter-spacing: 0.15px;
/* #endif */

  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

/* #ifdef H5 */
html,
body {
  min-width: 320px;
  margin: 0;
  overflow-x: hidden;
  background: var(--tms-bg);
}

@media (pointer: fine) {
  html {
    overscroll-behavior: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  page,
  .card {
    background: var(--tms-surface) !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
}

@media (prefers-contrast: more) {
  .card {
    border-color: var(--tms-text-secondary) !important;
  }
}
/* #endif */

@include control-reset.apply('tms');
@include form.native-field-grid-cells;

/* #ifdef H5 */
uni-scroll-view .uni-scroll-view {
  overscroll-behavior: contain;
}
/* #endif */

@include appearance.apply('tms', '.driver-page');
@include appearance.native-workbench('tms');
@if meta.mixin-exists('transport-apply', 'workspace') {
  @include workspace.transport-apply('driver');
}
@if meta.mixin-exists('account-pages', 'appearance') {
  @include appearance.account-pages('.driver-page');
}
@if meta.mixin-exists('operation-pages', 'appearance') {
  @include appearance.operation-pages('driver', 'tms');
}

/* #ifdef APP && VUE3-VAPOR */
/* Match the H5 driver-content gap on Vapor, where grid gap is unavailable. */
.driver-card { margin-bottom: 12px; }
.section-title { margin-bottom: 8px; }
/* #endif */

@if meta.mixin-exists('glass-panels', 'workspace') {
  @include workspace.glass-panels('driver', '.mobile-card-surface');
}
</style>
