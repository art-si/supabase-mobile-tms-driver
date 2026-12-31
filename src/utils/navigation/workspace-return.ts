// #ifdef H5
import { workspaceBackAction } from '@mobile-core/application-navigation'
import { leaveWorkspace, workspaceAccount } from '@mobile-core/workspace-account'
import { configuredWorkspaceReturn } from '@mobile-core/workspace-sso'
// #endif

function directWorkspaceReturn(): (() => void) | undefined {
  // #ifdef H5
  if (window.parent !== window || !document.referrer) return

  // Direct launches use the driver's own login. The referrer controls visibility
  // only. Neither the return URL nor the driver's session comes from it.
  const destination = configuredWorkspaceReturn()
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

// Login can cancel an in-progress handoff. Root tabs use only an established
// workspace connection or a direct link from the configured workspace.
export function driverWorkspaceReturn(): (() => void) | undefined {
  // #ifdef H5
  if (workspaceAccount()) return leaveWorkspace
  // #endif
  return directWorkspaceReturn()
}

export function driverRootReturn(): (() => void) | undefined {
  // #ifdef H5
  const established = workspaceBackAction()
  if (established) return established
  // #endif
  return directWorkspaceReturn()
}
