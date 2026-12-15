import Foundation
import Security

enum Pairing {
    static let url = URL(string:"https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-lockdown-pair")!
    static let service="com.olonsocietyacademy.lockdown.pair"
    static var query:[String:Any] { [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"device"] }
    static var token:String? {
        var q=query
        q[kSecReturnData as String]=true
        q[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,let data=result as? Data else {return nil}
        return String(data:data,encoding:.utf8)
    }
    static func store(_ token:String)throws {
        var q=query
        q[kSecValueData as String]=Data(token.utf8)
        q[kSecAttrAccessible as String]=kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemDelete(query as CFDictionary)
        guard SecItemAdd(q as CFDictionary,nil)==errSecSuccess else {throw failure("No se pudo guardar el vínculo. Revócalo en el portal y vuelve a intentar.")}
    }
    static func failure(_ msg:String)->NSError { NSError(domain:"OLFXPair",code:1,userInfo:[NSLocalizedDescriptionKey:msg]) }
    static func call(_ body:[String:Any])async throws->[String:Any] {
        var req=URLRequest(url:url,timeoutInterval:12)
        req.httpMethod="POST"
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.httpBody=try JSONSerialization.data(withJSONObject:body)
        let (data,res)=try await URLSession.shared.data(for:req)
        guard let http=res as? HTTPURLResponse else {throw failure("Sin respuesta de Virginia")}
        if http.statusCode==401 && body["action"] as? String=="report" {SecItemDelete(query as CFDictionary);throw failure("Vínculo revocado")}
        guard http.statusCode==200,let result=try JSONSerialization.jsonObject(with:data) as? [String:Any] else {throw failure("Código vencido, inválido o Virginia no disponible.")}
        return result
    }
    static func claim(_ code:String)async throws {
        guard token==nil else {throw failure("Ya existe un dispositivo vinculado.")}
        let result=try await call(["action":"claim","code":code.trimmingCharacters(in:.whitespacesAndNewlines),"platform":"ios"])
        guard let value=result["device_token"] as? String,value.count==64 else {throw failure("Vínculo no confirmado")}
        try store(value)
    }
    static func report(authorized:Bool, deadline:Date)async throws {
        guard let value=token else {throw failure("Dispositivo no vinculado")}
        _=try await call(["action":"report","device_token":value,"permission_granted":authorized,"active_until":deadline.timeIntervalSince1970*1000])
    }
}