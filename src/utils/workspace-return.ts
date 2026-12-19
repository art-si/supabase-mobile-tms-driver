// #ifdef H5
import { leaveWorkspace, workspaceAccount } from '@mobile-core/workspace-account'
import { workspaceReturnLocation } from '@mobile-core/workspace-sso'
// #endif

export function driverWorkspaceReturn(): (() => void) | undefined {
  // #ifdef H5
  if (workspaceAccount()) return leaveWorkspace
  if (window.parent !== window || !document.referrer) return

  // Direct launches use the driver's own login. The referrer controls visibility
  // only. Neither the return URL nor the driver's session comes from it.
  const destination = workspaceReturnLocation(
    String(import.meta.env.VITE_MOBILE_WORKSPACE_ORIGIN || '').trim(),
    import.meta.env.VITE_MOBILE_WORKSPACE_RETURN_URL || undefined
  )
  if (!destination) return
  const home = new URL(destination)
  const source = new URL(document.referrer)
  if (source.origin !== home.origin) return
  if (source.origin === window.location.origin &&
      source.pathname !== home.pathname && source.pathname !== home.pathname + 'index.html') return
  return () => window.location.assign(destination)
  // #endif
  // #ifndef H5
  return undefined
  // #endif
}
