import Foundation
import Security
import AppKit

enum Vault {
    static var query: Obj {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"local.relay.agentdesk.nano",
         kSecAttrAccount as String:"NanoGPT"]
    }
    static func check(_ code:OSStatus) throws {
        if code != errSecSuccess {
            throw NSError(domain:NSOSStatusErrorDomain,code:Int(code),userInfo:[NSLocalizedDescriptionKey:"Связка ключей macOS · \(code)"])
        }
    }
    static func read() throws -> String {
        var q=query
        q[kSecReturnData as String]=true
        var item:CFTypeRef?
        let status=SecItemCopyMatching(q as CFDictionary,&item)
        if status==errSecItemNotFound {return ""}
        try check(status)
        return (item as? Data).flatMap{String(data:$0,encoding:.utf8)} ?? ""
    }
    static func store(_ key:String) throws {
        let q=query
        if key.isEmpty {
            let code=SecItemDelete(q as CFDictionary)
            if code != errSecItemNotFound {try check(code)}
            return
        }
        let attrs=[kSecValueData as String:Data(key.utf8)]
        let code=SecItemUpdate(q as CFDictionary,attrs as CFDictionary)
        if code==errSecItemNotFound {
            try check(SecItemAdd(q.merging(attrs){_,new in new} as CFDictionary,nil))
        } else {try check(code)}
    }
}

func cliEnvironment()->[String:String] {
    var env=ProcessInfo.processInfo.environment
    env["PATH"]="/opt/homebrew/bin:/usr/local/bin:"+(env["PATH"] ?? "/usr/bin:/bin")
    for name in [AgentRun.credential,"NANOGPT_API_KEY","OPENAI_API_KEY","CODEX_API_KEY"] {env.removeValue(forKey:name)}
    return env
}

func usageFields(_ e:Obj)->Obj {
    let u=e["usage"] as? Obj ?? [:]
    let price=e["x_nanogpt_pricing"] as? Obj ?? [:]
    var out:Obj=[:]
    func field(_ k:String,_ value:Any?){
        guard let v=value,let n=Double(String(describing:v)),n.isFinite,n>=0 else {return}
        out[k]=n
    }
    field("input",u["prompt_tokens"] ?? u["input_tokens"] ?? price["inputTokens"])
    field("output",u["completion_tokens"] ?? u["output_tokens"] ?? price["outputTokens"])
    field("cached",u["cached_input_tokens"] ?? (u["prompt_tokens_details"] as? Obj)?["cached_tokens"])
    let unit=((price["currency"] ?? price["paymentSource"]) as? String)?.uppercased()
    if unit=="USD" || unit=="XNO" {
        field(unit=="USD" ? "usd":"xno",price["amount"] ?? price["cost"])
    } else if unit==nil {
        field("usd",u["cost"])
    }
    return out
}

extension Relay {
    func loadNano(){
        nanoPending=false
        do {
            key=try Vault.read()
            credentialsError=""
            if !key.isEmpty {refreshAccount();catalog()}
        } catch {
            credentialsError="Нет доступа к ключу. Нажми «Обновить», чтобы повторить запрос."
        }
    }
    func setKey(_ next:String){
        do {
            try Vault.store(next)
            nanoPending=false
            key=next
            credentialsError=""
            refreshAccount()
            if !next.isEmpty {catalog()}
        }catch{send(["type":"notice","text":"Ключ не изменён. "+error.localizedDescription])}
        config()
    }
    func checkLogin(_ login:Bool=false,probe:String=""){
        guard let cli=cli, !checking else {return}
        checking=true
        config()
        DispatchQueue.global().async {
            func run(_ args:[String])->String {
                let p=Process(),output=Pipe()
                p.executableURL=URL(fileURLWithPath:cli)
                p.environment=cliEnvironment()
                p.arguments=args;p.standardOutput=output;p.standardError=output
                p.standardInput=FileHandle.nullDevice
                do {try p.run()} catch {return ""}
                let data=output.fileHandleForReading.readDataToEndOfFile()
                p.waitUntilExit()
                return p.terminationStatus==0 ? String(decoding:data,as:UTF8.self).lowercased() : ""
            }
            if login {_=run(["login"])}
            let status=run(["login","status"])
            let home=cliEnvironment()["CODEX_HOME"].map {URL(fileURLWithPath:$0)} ??
                FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".codex")
            let rows=(try? Data(contentsOf:home.appendingPathComponent("models_cache.json"))).map(codexModelRows) ?? []
            DispatchQueue.main.async{
                self.checking=false
                self.codexPending=false
                self.auth=status.contains("logged in using chatgpt") ? "ChatGPT" : status.contains("logged in") ? "Codex" : ""
                self.send(["type":"codexCatalog","rows":rows])
                self.config(probe:probe)
            }
        }
    }
    func request(_ path:String,secret:String="") async throws ->Obj{
        var req=URLRequest(url:URL(string:"https://api.nano-gpt.com/api/"+path)!)
        req.timeoutInterval=25
        if path=="check-balance" {
            req.httpMethod="POST"
            req.setValue(secret,forHTTPHeaderField:"x-api-key")
        }else if !secret.isEmpty {req.setValue("Bearer "+secret,forHTTPHeaderField:"Authorization")}
        let session=URLSession(configuration:.ephemeral,delegate:RedirectGuard(),delegateQueue:nil)
        defer {session.invalidateAndCancel()}
        let (data,response)=try await session.data(for:req)
        let code=(response as? HTTPURLResponse)?.statusCode ?? 0
        guard code==200,let obj=try JSONSerialization.jsonObject(with:data) as? Obj else {
            throw NSError(domain:"NanoGPT",code:code,userInfo:[NSLocalizedDescriptionKey:"NanoGPT · HTTP \(code)"])
        }
        return obj
    }
    func catalog(){
        guard !catalogLoading else{return}
        catalogLoading=true
        Task {
            defer {catalogLoading=false;config()}
            do {
                let res=try await request("v1/models?detailed=true")
                let rows=(res["data"] as? [Obj] ?? []).compactMap(modelRow)
                send(["type":"catalog","rows":rows])
            }catch{send(["type":"catalog","rows":[],"error":"Каталог недоступен. Можно указать ID вручную."])}
        }
    }
    func refreshAccount(){
        generation+=1
        let tick=generation,secret=key
        send(["type":"billing","loading":!key.isEmpty])
        guard !secret.isEmpty else {return}
        Task {
            var result:Obj=["type":"billing","loading":false]
            do {
                let b=try await request("check-balance",secret:secret)
                result["balance"]=b["usd_balance"]
                result["nano"]=b["nano_balance"]
            }catch{result["balanceError"]=error.localizedDescription}
            guard tick==generation else{return}
            do{
                let u=try await request("v1/usage",secret:secret)
                for k in ["from","to","totals","byDay","byModel"] {result[k]=u[k]}
            }catch{result["usageError"]=error.localizedDescription}
            guard tick==generation else{return}
            send(result)
        }
    }
}
