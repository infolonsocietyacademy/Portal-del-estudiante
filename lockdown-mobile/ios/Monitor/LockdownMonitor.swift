import DeviceActivity
final class LockdownMonitor: DeviceActivityMonitor {
    override func intervalDidStart(for activity:DeviceActivityName) {
        super.intervalDidStart(for:activity)
        if activity == LockState.activity { LockState.reconcile() }
    }
    override func intervalDidEnd(for activity:DeviceActivityName) {
        super.intervalDidEnd(for:activity)
        if activity == LockState.activity { LockState.reconcile() }
    }
}