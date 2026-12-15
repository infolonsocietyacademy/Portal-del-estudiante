import SwiftUI
import Foundation
import Combine
import FamilyControls
import ManagedSettings

@main struct LockdownApp: App {
    var body: some Scene { WindowGroup { LockdownView().preferredColorScheme(.dark) } }
}
struct LockdownView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var selection = LockState.selection
    @State private var picker = false
    @State private var authorized = false
    @State private var confirmed = false
    @State private var riskConfirmed = false
    @State private var minutes = 30
    @State private var message = ""
    @State private var pairCode = ""
    @State private var paired = Pairing.token != nil
    @State private var syncing = false
    @State private var now = Date()
    private let timer = Timer.publish(every:1,on:.main,in:.common).autoconnect()
    var remaining: Int { max(0,Int(ceil(LockState.deadline.timeIntervalSince(now)))) }
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:18) {
                Text("OLFX LOCKDOWN").font(.largeTitle.bold())
                Text("Motor local · MT4 y MT5").foregroundStyle(.secondary)
                Text(paired ? "Vínculo guardado · Virginia" : "No vinculado").font(.headline)
                if !paired {
                    SecureField("Pega el código del portal",text:$pairCode).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Vincular celular") {
                        syncing=true
                        Task {
                            do {try await Pairing.claim(pairCode);pairCode="";paired=true;try await Pairing.report(authorized:authorized,deadline:LockState.deadline);message="Dispositivo vinculado"}
                            catch {paired=Pairing.token != nil;message=error.localizedDescription}
                            syncing=false
                        }
                    }.disabled(syncing || pairCode.trimmingCharacters(in:.whitespacesAndNewlines).count != 64)
                } else {
                    Button("Enviar estado a Virginia") { report() }.disabled(syncing)
                }
                Text(authorized ? (remaining > 0 ? "Restricción solicitada al sistema" : "Disponible") : "Permiso no autorizado").font(.headline)
                if remaining > 0 {
                    Text(String(format:"%02d:%02d:%02d",remaining/3600,remaining/60%60,remaining%60)).font(.system(size:44,weight:.bold,design:.monospaced))
                }
                Button("Autorizar Tiempo en pantalla") {
                    Task {
                        do { try await AuthorizationCenter.shared.requestAuthorization(for:.individual); refresh() }
                        catch { message=error.localizedDescription }
                    }
                }.disabled(authorized || remaining > 0)
                Button("Seleccionar MetaTrader 4 y 5") { picker=true }
                    .disabled(!authorized || remaining > 0)
                    .familyActivityPicker(isPresented:$picker,selection:$selection)
                ForEach(Array(selection.applicationTokens),id:\.self) { token in Label(token) }
                Text("Apple protege la identidad de las apps seleccionadas. Revisa sus iconos y nombres. Elige exclusivamente MT4 y/o MT5; no categorías ni sitios.").font(.footnote)
                Toggle("Confirmo que solo seleccioné MT4/MT5",isOn:$confirmed).disabled(remaining > 0)
                Picker("Duración",selection:$minutes) {
                    ForEach([15,30,60,120,480],id:\.self) { Text("\($0) min").tag($0) }
                }.disabled(remaining > 0)
                Toggle("No tengo posiciones ni órdenes pendientes y puedo gestionar emergencias por otra vía",isOn:$riskConfirmed).disabled(remaining > 0)
                Button("Iniciar restricción real") {
                    do { try LockState.begin(selection,minutes:minutes); message="Restricción solicitada. Comprueba MT4/MT5."; refresh(); if paired {report()} }
                    catch { message=error.localizedDescription }
                }.buttonStyle(.borderedProminent).disabled(!authorized || remaining > 0 || !confirmed || !riskConfirmed || !LockState.valid(selection))
                Text(message).foregroundStyle(.secondary)
                Text("El portal muestra el último reporte manual. No hay cancelación dentro de la app; los permisos de iOS siguen bajo tu control. El fin del bloqueo depende de los eventos del sistema. Prueba primero en demo.").font(.footnote)
            }.padding()
        }.onAppear { refresh() }
         .onReceive(timer) { date in
             let expired = remaining > 0 && LockState.deadline <= date
             now=date
             if expired { refresh() }
         }
         .onChange(of:scenePhase) { value in if value == .active { refresh() } }
         .onChange(of:selection.applicationTokens) { _ in confirmed=false }
         .onChange(of:selection.categoryTokens) { _ in confirmed=false }
         .onChange(of:selection.webDomainTokens) { _ in confirmed=false }
    }
    func report() {
        guard !syncing, paired else {return}
        syncing=true
        Task {do {try await Pairing.report(authorized:authorized,deadline:LockState.deadline);message="Estado enviado a Virginia"} catch {paired=Pairing.token != nil;message=error.localizedDescription};syncing=false}
    }
    func refresh() {
        now=Date()
        authorized=AuthorizationCenter.shared.authorizationStatus == .approved
        LockState.reconcile()
    }
}