import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity

enum LockState {
    static let group = "group.com.olonsocietyacademy.lockdown"
    static var prefs: UserDefaults? { UserDefaults(suiteName: group) }
    static let store = ManagedSettingsStore(named: .init("olfx-metatrader"))
    static let activity = DeviceActivityName("olfx-lockdown-timer")
    static var deadline: Date { Date(timeIntervalSince1970: prefs?.double(forKey:"deadline") ?? 0) }
    static var active: Bool { deadline > Date() }
    static var selection: FamilyActivitySelection {
        guard let data = prefs?.data(forKey:"selection"),
              let value = try? JSONDecoder().decode(FamilyActivitySelection.self, from:data) else { return FamilyActivitySelection() }
        return value
    }
    static func valid(_ value: FamilyActivitySelection) -> Bool {
        (1...2).contains(value.applicationTokens.count) && value.categoryTokens.isEmpty && value.webDomainTokens.isEmpty
    }
    static func reconcile() {
        let value = selection
        if active && valid(value) && AuthorizationCenter.shared.authorizationStatus == .approved {
            store.shield.applications = value.applicationTokens
        } else {
            store.shield.applications = nil
        }
    }
    static func begin(_ value: FamilyActivitySelection, minutes: Int) throws {
        guard !active, valid(value), [15,30,60,120,480].contains(minutes),
              AuthorizationCenter.shared.authorizationStatus == .approved,
              let prefs = prefs else { throw NSError(domain:"OLFX",code:1,userInfo:[NSLocalizedDescriptionKey:"Permiso o selección no válidos, o bloqueo vigente."]) }
        let data = try JSONEncoder().encode(value)
        let now = Date()
        let end = now.addingTimeInterval(Double(minutes * 60))
        var cal = Calendar.current
        cal.timeZone = TimeZone.current
        func components(_ date: Date) -> DateComponents {
            var result = cal.dateComponents([.year,.month,.day,.hour,.minute,.second],from:date)
            result.calendar = cal
            result.timeZone = cal.timeZone
            return result
        }
        // Start just before now to keep the 15-minute option above the minimum interval.
        let schedule = DeviceActivitySchedule(intervalStart:components(now.addingTimeInterval(-5)),intervalEnd:components(end),repeats:false)
        let center = DeviceActivityCenter()
        center.stopMonitoring([activity])
        prefs.set(data,forKey:"selection")
        prefs.set(end.timeIntervalSince1970,forKey:"deadline")
        do {
            try center.startMonitoring(activity,during:schedule)
            reconcile()
        } catch {
            prefs.removeObject(forKey:"deadline")
            store.shield.applications = nil
            throw error
        }
    }
}