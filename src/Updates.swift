import AppKit
import Sparkle

extension Relay: SPUUpdaterDelegate {
    func sendUpdateStatus() {
        let updater=updates.updater
        let date=updater.lastUpdateCheckDate.map { $0.formatted(date:.abbreviated,time:.shortened) }
        send(["type":"updateStatus",
              "version":Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "",
              "automatic":updater.automaticallyChecksForUpdates,
              "canCheck":pendingInstall != nil || updater.canCheckForUpdates,
              "checked":date ?? ""])
    }

    func updater(_ updater:SPUUpdater, didFinishUpdateCycleFor updateCheck:SPUUpdateCheck, error:Error?) {
        if error != nil {
            pendingInstall=nil
            send(["type":"updateAborted"])
        }
        sendUpdateStatus()
    }

    // WebKit owns the queue across chats. A moment with no CLI processes
    // between two waves is not enough to decide that it is safe to quit.
    func updater(_ updater:SPUUpdater, shouldPostponeRelaunchForUpdate item:SUAppcastItem,
                 untilInvokingBlock installHandler:@escaping ()->Void) -> Bool {
        pendingInstall=installHandler
        sendUpdateStatus()
        send(["type":"updateReady"])
        return true
    }
}
