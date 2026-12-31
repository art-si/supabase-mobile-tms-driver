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
import { isAndroidApp } from '@mobile-core/platform'
if (isAndroidApp() && window.self === window.top) document.documentElement.classList.add('driver-android')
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

/* #ifdef MP-WEIXIN */
@include mobile.apply('tms', $embed-body-font: false);
/* #endif */
/* #ifndef MP-WEIXIN */
@include mobile.apply('tms');
/* #endif */
@include workspace.apply('driver', $glass-error-panels: true);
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
/* Only body should scroll. Clipping keeps a card shadow from creating an
   extra vertical scroll port inside uni-page-body and consuming the first swipe. */
uni-page-body {
  overflow-x: clip;
}

html,
body {
  min-width: 320px;
  margin: 0;
  overflow-x: hidden;
  background: var(--tms-bg);
}

/* This shell scrolls body. Keep it as the drawer's scroll-lock target
   so the content behind the sheet stays at the same offset. */
html body:has(.glass-sheet) {
  overflow: hidden auto;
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

/* #ifdef APP-HARMONY && VUE3-VAPOR */
/* Native text does not inherit tracking or weight from the page and heading views. */
.driver-page { --mobile-empty-description-spacing: 0.15px; }
.section-title {
  --mobile-section-description-weight: 700;
  --mobile-section-description-spacing: -0.16px;
}
/* The compact shell uses 12px. Driver operation cards on H5 keep a 16px
   inset plus the transparent 1px edge, including the glass variant. */
.driver-card {
  padding: 16px;
  border-width: 1px;
  border-color: transparent;
}
/* MobileWorkspace supplies concrete heading, label and picker sizes on Vapor. */
.driver-operation-form {
  --mobile-heading-weight: 650;
  --mobile-field-label-line-height: 1.43;
  --mobile-field-label-weight: 500;
  --mobile-auth-field-inner-gap: 8px;
  --mobile-field-inset: 19px;
  --mobile-picker-inner-height: 46px;
}
.driver-operation-heading { margin-bottom: 12px; }
.driver-evidence-heading { --mobile-section-heading-gap: 0px; margin-bottom: 12px; }
.driver-evidence-title { margin-bottom: 0; }
.driver-evidence-copy { margin-bottom: 12px; }
/* Keep the same text and divider origins as a 12px web inset plus the
   compact card edge. The absolute divider leaves the row height intact. */
.driver-document-row,
.driver-service-option {
  --mobile-row-inset: 13px;
  position: relative;
  padding-left: 13px;
  padding-right: 13px;
  border-top-width: 0;
}
.mobile-group-title {
  margin-left: 10px;
  color: var(--mobile-workspace-muted);
  font-size: var(--mobile-type-name, 14px);
  font-weight: 600;
}
/* #endif */
</style>
