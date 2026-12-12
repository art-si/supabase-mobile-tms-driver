<script setup lang="ts">
import { useBusinessAppearance } from '@mobile-core/business-appearance'
import { SUPABASE_URL, SUPABASE_KEY } from '@/api/supabase'
// #ifdef APP && VUE3-VAPOR
import { useNativeIconFont } from '@mobile-core/native-icon-font'
useNativeIconFont()
// #endif
import { useStartupData } from '@mobile-core/startup'
import { useAuthStore } from '@/stores/auth'
import { useDictionaryStore } from '@/stores/dictionary'
// #ifdef H5
import { onLaunch } from '@dcloudio/uni-app'
import { App as NativeApp } from '@capacitor/app'
import { registerAndroidBackHandler } from '@mobile-core/android-back'

onLaunch(() => registerAndroidBackHandler(NativeApp))
// #endif

useStartupData(useAuthStore, useDictionaryStore)

const appearanceAuth = useAuthStore()
useBusinessAppearance(() => appearanceAuth.session, SUPABASE_URL, SUPABASE_KEY)
</script>

<style lang="scss">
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
/* #ifndef APP-HARMONY */
  min-height: 100%;
/* #endif */

/* #ifdef APP-HARMONY */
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

/* #ifndef APP-HARMONY */
  letter-spacing: 0.01em;
/* #endif */

/* #ifdef APP-HARMONY */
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

/* #ifndef APP */
// Override the uni-button disabled default without changing the send action.
.driver-page.mobile-workspace .conversation__send.mobile-action {
  color: var(--mobile-workspace-on-accent);
  border-radius: var(--mobile-control-radius);
}

.driver-page.mobile-workspace .conversation__send.mobile-action.conversation__send--disabled {
  color: var(--mobile-workbench-disabled-ink);
  background-color: var(--mobile-workbench-disabled-surface);
  opacity: 1;
}
/* #endif */
</style>
