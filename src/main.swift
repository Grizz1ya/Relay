import AppKit
import WebKit
import Sparkle
import Foundation

typealias Obj = [String:Any]
let cli = ["/opt/homebrew/bin/codex","/usr/local/bin/codex",
           "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex",
           "/Applications/Codex.app/Contents/Resources/codex"].first { FileManager.default.isExecutableFile(atPath:$0) }

@MainActor final class Relay: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSWindowDelegate {
    var web: WKWebView!
    var window:NSWindow!
    var key = ""
    var auth="", credentialsError=""
    var nanoPending=true, codexPending=true
    var checking=false, catalogLoading=false
    var generation=0
    var sessionFile:URL {dir.appendingPathComponent("session-v5.6.json")}
    var job:Task<Void,Never>?
    var children=[String:Process]()
    var replays=[String:NanoReplay]()
    var slots=RunSlots()
    var nanoActivity:TimeInterval=0
    var nanoFinished:TimeInterval?
    let dir = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("RelayLocal")
    var history:URL { dir.appendingPathComponent("chats.json") }
    var readOnly = false
    var updates:SPUStandardUpdaterController!
    var pendingInstall:(()->Void)?
    func applicationDidFinishLaunching(_ note:Notification) {
        let menu = NSMenu()
        NSApp.mainMenu = menu
        func group(_ name:String,_ defs:[(String,String,String)]) {
            let item = NSMenuItem()
            menu.addItem(item)
            let sub = NSMenu(title:name)
            item.submenu = sub
            for (title,action,key) in defs { sub.addItem(withTitle:title,action:NSSelectorFromString(action),keyEquivalent:key) }
        }
        group("Relay",[("Проверить обновления…","checkForUpdates:",""),("Скрыть Relay","hide:","h"),("Завершить Relay","terminate:","q")])
        group("Правка",[("Отменить","undo:","z"),("Повторить","redo:","Z"),("Вырезать","cut:","x"),("Копировать","copy:","c"),("Вставить","paste:","v"),("Выделить всё","selectAll:","a")])
        group("Окно",[("Свернуть","performMiniaturize:","m"),("Закрыть","performClose:","w")])
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"relay")
        web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = self
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width:1360,height:840)
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:min(1320,screen.width-36),height:min(836,screen.height-58)), styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
        window.title="Relay"
        window.appearance = NSAppearance(named:.darkAqua)
        window.minSize=NSSize(width:800,height:570)
        window.contentView=web
        window.delegate=self
        window.isReleasedWhenClosed=false
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        let file = Bundle.main.url(forResource:"index",withExtension:"html")!
        web.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
        updates=SPUStandardUpdaterController(startingUpdater:true,updaterDelegate:self,userDriverDelegate:nil)
        menu.items.first?.submenu?.items.first?.target=updates
    }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url == Bundle.main.url(forResource:"index",withExtension:"html") && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ note:Notification){ stop() }
    func stop(_ id:String?=nil) {
        let ids=id.map{[$0]} ?? Array(slots.ids)
        for token in ids where slots.ids.contains(token) {
            slots.release(token)
            replays.removeValue(forKey:token)?.stop()
            if let p=children.removeValue(forKey:token) {stopRunner(p)}
            else {job?.cancel();job=nil}
        }
    }
    func send(_ info:Obj) {
        web.callAsyncJavaScript("window.receive(data)",arguments:["data":info],in:nil,in:.page,completionHandler:nil)
    }
    func emit(_ id:String,_ type:String,_ text:String="",failure:String?=nil) {
        guard slots.ids.contains(id) else {return}
        var event:Obj=["type":type,"id":id,"text":text]
        event["failure"]=failure
        send(event)
        if ["done","error","cancelled"].contains(type) {
            slots.release(id);children[id]=nil;job=nil
            replays.removeValue(forKey:id)?.stop()
        }
    }
    func config(probe:String="") {
        send(["type":"config","key":!key.isEmpty,"cli":cli != nil,"auth":auth,"checking":checking,"vault":credentialsError,
              "catalogLoading":catalogLoading,"nanoPending":nanoPending,"codexPending":codexPending && cli != nil,"probe":probe])
    }
    func usage(_ id:String,_ data:Obj){
        if slots.ids.contains(id) && !data.isEmpty {send(["type":"meter","id":id,"data":data])}
    }
    func promptKey(){
        let a=NSAlert()
        a.messageText="Подключить NanoGPT"
        a.informativeText="Вставь API-ключ NanoGPT. Он сохранится в Связке ключей macOS. Relay проверит баланс и статистику. Запросы расходуют баланс NanoGPT."
        let field=NSSecureTextField(frame:NSRect(x:0,y:0,width:350,height:26))
        field.placeholderString="API-ключ"
        a.accessoryView=field
        a.window.initialFirstResponder=field
        a.addButton(withTitle:"Подключить")
        a.addButton(withTitle:"Отмена")
        if a.runModal() == .alertFirstButtonReturn {
            let k=field.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
            if !k.isEmpty && !k.contains(where:{$0.isWhitespace}) {setKey(k)} else {send(["type":"notice","text":"Проверь ключ. Убери пробелы и переносы строк."])}
        }
        config()
    }
    func picker(_ folder:Bool) {
        let p=NSOpenPanel()
        p.canChooseFiles = !folder
        p.canChooseDirectories=folder
        p.allowsMultipleSelection=true
        p.prompt=folder ? "Добавить папки" : "Прикрепить"
        guard p.runModal() == .OK else {return}
        if folder {send(["type":"folders","paths":p.urls.map{$0.resolvingSymlinksInPath().path}]);return}
        var files=[Obj]()
        var size=0
        for url in p.urls {
            let filename=url.lastPathComponent
            guard let attrs=try? url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey]),
                  attrs.isRegularFile==true, let count=attrs.fileSize, count+size<=2_000_000,
                  !filename.hasPrefix(".env"), !["pem","key","p12"].contains(url.pathExtension.lowercased()),
                  let content=try? String(contentsOf:url,encoding:.utf8), !content.contains("\0") else {
                send(["type":"notice","text":"Нужны текстовые файлы UTF-8 до 2 МБ суммарно, без ключей и .env."]);return
            }
            size+=count
            files.append(["name":filename,"text":content])
        }
        send(["type":"files","files":files])
    }
    func userContentController(_ c:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let b=message.body as? Obj, let action=b["action"] as? String else {return}
        let id=b["id"] as? String ?? ""
        switch action {
        case "ready":
            config()
            var state:Obj=["chats":[Obj]()]
            do {
                let exists:(String)->Bool=FileManager.default.fileExists(atPath:)
                let input=[sessionFile,dir.appendingPathComponent("session-v5.4.json"),dir.appendingPathComponent("session-v5.3.json"),dir.appendingPathComponent("session-v5.2.json"),dir.appendingPathComponent("session-v5.1.json")]+[5,4,3,2].map{dir.appendingPathComponent("session-v\($0).json")}
                let savedFile=input.first{exists($0.path)} ?? sessionFile
                if exists(savedFile.path) {
                    let json=try JSONSerialization.jsonObject(with:Data(contentsOf:savedFile))
                    guard let saved=json as? Obj,saved["chats"] is [Obj] else {throw CocoaError(.fileReadCorruptFile)}
                    state=saved
                } else if exists(history.path) {
                    let json=try JSONSerialization.jsonObject(with:Data(contentsOf:history))
                    guard let previous=json as? [Obj] else {throw CocoaError(.fileReadCorruptFile)}
                    state["chats"]=previous
                }
            }catch{readOnly=true}
            // JSON preserves distinct empty arrays across the Foundation/WebKit bridge.
            if let bytes=try? JSONSerialization.data(withJSONObject:state) {
                web.callAsyncJavaScript("window.receive({type:'load',state:JSON.parse(json),readOnly:locked})",
                    arguments:["json":String(decoding:bytes,as:UTF8.self),"locked":readOnly],
                    in:nil,in:.page,completionHandler:nil)
            } else {
                readOnly=true
                send(["type":"load","state":["chats":[Obj]()],"readOnly":true])
            }
            if nanoPending {loadNano()}
            config()
            if codexPending {checkLogin()}
        case "prepare":
            if b["nano"] as? Bool == true && nanoPending {loadNano()}
            if b["codex"] as? Bool == true && codexPending && cli != nil && !checking {
                checkLogin(probe:id)
            } else { config(probe:id) }
        case "updateStatus": sendUpdateStatus()
        case "checkUpdates":
            if pendingInstall != nil {send(["type":"updateReady"])}
            else {updates.checkForUpdates(nil)}
        case "automaticUpdates":
            if let enabled=b["enabled"] as? Bool {updates.updater.automaticallyChecksForUpdates=enabled}
            sendUpdateStatus()
        case "save","restartForUpdate":
            let installing=action=="restartForUpdate"
            if installing && (pendingInstall==nil || !slots.ids.isEmpty || readOnly) {
                send(["type":"updateFailed","text":"Не удалось подготовить перезапуск. Заверши задачи и проверь сохранение чатов."])
                return
            }
            guard !readOnly,let state=b["state"] as? Obj,state["chats"] is [Obj] else {return}
            do {
                try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
                try JSONSerialization.data(withJSONObject:state).write(to:sessionFile,options:.atomic)
                if installing {
                    let resume=pendingInstall
                    pendingInstall=nil
                    resume?()
                }
            } catch {send(["type":installing ? "updateFailed":"notice","text":"Не удалось сохранить историю"])}
        case "refresh":
            if key.isEmpty {loadNano()} else {refreshAccount()}
            config()
            checkLogin()
        case "login":checkLogin(true)
        case "catalog":catalog()
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(b["text"] as? String ?? "",forType:.string)
        case "key": promptKey()
        case "forget":setKey("")
        case "api":NSWorkspace.shared.open(URL(string:"https://nano-gpt.com/api")!)
        case "folder","files":picker(action=="folder")
        case "stop":stop(id)
        case "plain","agent":
            guard !id.isEmpty else {return}
            guard !slots.ids.contains(id) else {return}
            let batch=action=="agent" && b["inspection"] as? Bool==true && b["computerUse"] as? Bool != true ? b["batch"] as? String : nil
            guard slots.reserve(id,readBatch:batch) else {
                send(["id":id,"type":"error","text":"Другой процесс ещё работает."])
                return
            }
            if action=="plain" || b["provider"] as? String=="nano" {
                guard !key.isEmpty else {emit(id,"error","Проверь ключ NanoGPT в настройках.");return}
            } else if auth != "ChatGPT" {
                emit(id,"error","Проверь вход ChatGPT в настройках.");return
            }
            if action=="plain" {job=Task{await self.nano(b,id)}}
            else {codex(b,id)}
        default: break
        }
    }
    func nano(_ b:Obj,_ id:String) async {
        guard let model=b["model"] as? String, !model.isEmpty, !key.isEmpty, let messages=b["messages"] as? [Obj] else {emit(id,"error","Подключи NanoGPT");return}
        var req=URLRequest(url:URL(string:"https://api.nano-gpt.com/api/v1/chat/completions")!)
        req.httpMethod="POST"
        req.timeoutInterval=600
        req.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        let params:Obj=["model":model,"messages":messages,"stream":true,"stream_options":["include_usage":true],"max_tokens":max(1,min(32768,b["maxOutput"] as? Int ?? 32768))]
        let conf=URLSessionConfiguration.ephemeral
        conf.urlCache=nil
        let session=URLSession(configuration:conf,delegate:RedirectGuard(),delegateQueue:nil)
        nanoActivity=ProcessInfo.processInfo.systemUptime
        nanoFinished=nil
        let timeout=Task { @MainActor in
            while !Task.isCancelled && self.slots.ids.contains(id) {
                do {try await Task.sleep(nanoseconds:1_000_000_000)} catch {return}
                guard self.slots.ids.contains(id) else {return}
                let now=ProcessInfo.processInfo.systemUptime
                if let end=self.nanoFinished,now-end>=3 {
                    // Some SSE providers send finish_reason without a trailing [DONE].
                    self.job?.cancel()
                    self.emit(id,"done")
                    return
                }
                if now-self.nanoActivity>=600 {
                    self.job?.cancel()
                    self.emit(id,"error","Нет событий от NanoGPT 10 минут. Запрос остановлен.",failure:"timeout")
                    return
                }
            }
        }
        defer {timeout.cancel();session.invalidateAndCancel()}
        do {
            req.httpBody=try JSONSerialization.data(withJSONObject:params)
            let (bytes,response)=try await session.bytes(for:req)
            let status=(response as? HTTPURLResponse)?.statusCode ?? 0
            guard status==200 else {
                let reason=[401:"Проверь API-ключ",403:"Нет доступа к модели",402:"Проверь баланс",429:"Лимит запросов",400:"Проверь размер контекста и модель",413:"Слишком большой запрос"][status] ?? "Запрос отклонён"
                emit(id,"error","NanoGPT \(status) · "+reason,failure:[502,503,504].contains(status) ? "gateway" : nil);return
            }
            try Task.checkCancellation()
            nanoActivity=ProcessInfo.processInfo.systemUptime
            emit(id,"phase","Соединение открыто · жду ответ")
            var buf="", last=Date(),received=false,finished=false
            var lastProgress=Date.distantPast
            for try await raw in bytes.lines {
                try Task.checkCancellation()
                guard raw.hasPrefix("data:") else {continue}
                let line=raw.dropFirst(5).trimmingCharacters(in:.whitespaces)
                if line=="[DONE]" {finished=true;break}
                guard let e=try? JSONSerialization.jsonObject(with:Data(line.utf8)) as? Obj else {continue}
                usage(id,usageFields(e))
                if e["error"] != nil || (e["x_nanogpt_pricing"] as? Obj)?["error"] is Obj {emit(id,"error","NanoGPT прервал генерацию");return}
                guard let choice=(e["choices"] as? [Obj])?.first else {continue}
                let delta=choice["delta"] as? Obj ?? [:]
                if let text=delta["content"] as? String,!text.isEmpty {
                    nanoActivity=ProcessInfo.processInfo.systemUptime
                    buf+=text;received=true
                } else if let part=(delta["reasoning_content"] ?? delta["reasoning"]) as? String,!part.isEmpty,
                          Date().timeIntervalSince(lastProgress)>1 {
                    nanoActivity=ProcessInfo.processInfo.systemUptime
                    emit(id,"phase","Модель обрабатывает запрос")
                    lastProgress=Date()
                }
                if Date().timeIntervalSince(last)>0.075 && !buf.isEmpty {emit(id,"delta",buf);buf="";last=Date()}
                if let end=choice["finish_reason"] as? String {
                    if end != "stop" {emit(id,"delta",buf);emit(id,"error","Генерация остановлена · "+end);return}
                    finished=true
                    if !buf.isEmpty {emit(id,"delta",buf);buf=""}
                    if received {nanoFinished=ProcessInfo.processInfo.systemUptime}
                    emit(id,"phase","Получение статистики")
                }
            }
            if !buf.isEmpty {emit(id,"delta",buf)}
            if finished && received {emit(id,"done")} else {emit(id,"error","Поток остановлен или ответ пуст.",failure:"incomplete")}
        } catch {emit(id,"error",error.localizedDescription)}
    }
    func codex(_ b:Obj,_ id:String) {
        guard b["provider"] as? String=="nano" else {launchCodex(b,id);return}
        guard let model=b["model"] as? String else {emit(id,"error","Не указана модель NanoGPT.");return}
        do {
            let bridge=try NanoReplay(model:model,key:key,computerUse:b["computerUse"] as? Bool == true){ [weak self] status in
                DispatchQueue.main.async {self?.emit(id,"phase",status)}
            }
            replays[id]=bridge
            Task {
                do {
                    let port=try await bridge.start()
                    guard replays[id] === bridge else {return}
                    launchCodex(b,id,endpoint:(port,bridge.token))
                } catch {
                    if replays[id] === bridge {emit(id,"error","Не удалось подготовить историю инструментов NanoGPT.")}
                }
            }
        } catch {emit(id,"error",error.localizedDescription)}
    }
    func launchCodex(_ b:Obj,_ id:String,endpoint:(port:UInt16,token:String)?=nil) {
        guard let cli=cli else {emit(id,"error","Нужен Codex CLI. Установи Codex или приложение ChatGPT.");return}
        let run:AgentRun,proc:Process
        let secret=b["provider"] as? String=="nano" ? key : ""
        do {
            run=try AgentRun(b,storage:dir,replayPort:endpoint?.port)
            proc=try run.process(cli:cli,environment:cliEnvironment(),key:endpoint?.token ?? "",storage:dir)
        } catch {emit(id,"error",error.localizedDescription);return}
        let replay=replays[id]
        let input=Pipe(),output=Pipe()
        proc.standardInput=input;proc.standardOutput=output;proc.standardError=FileHandle.nullDevice
        do {try proc.run()} catch {emit(id,"error",error.localizedDescription);return}
        children[id]=proc
        emit(id,"phase","Запуск сессии Codex")
        DispatchQueue.global().async {
            try? input.fileHandleForWriting.write(contentsOf:run.input)
            try? input.fileHandleForWriting.close()
        }
        DispatchQueue.global().async {
            var answered=false,warning=""
            let end=AgentStream().read(output.fileHandleForReading,process:proc){ obj in
                let phase=phaseFor(obj)
                if obj["type"] as? String=="turn.completed" {
                    let fields=usageFields(obj)
                    DispatchQueue.main.async{self.usage(id,fields)}
                }
                guard let (type,raw)=eventText(obj) else {
                    if let phase {DispatchQueue.main.async {self.emit(id,"phase",phase)}}
                    return
                }
                let command=commandInfo(obj,secret:secret)
                let cleaned=safeOutput(raw,secret:secret)
                let text=command == nil ? cleaned : String(cleaned.prefix(390))
                if type=="warning" {
                    warning=String((run.service == .nano ? nanoErrorMessage(text) : text).prefix(600))
                    let retry=text.lowercased().contains("reconnect") || text.lowercased().contains("retry")
                    let label=retry ? "Переподключение к провайдеру" : "Предупреждение Codex"
                    DispatchQueue.main.async {self.emit(id,"log",label)}
                    return
                }
                if type=="message" && !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {answered=true}
                if type=="log" {
                    let preview=commandPreview(obj,secret:secret)
                    DispatchQueue.main.async {
                        guard self.slots.ids.contains(id) else {return}
                        var entry:Obj=["type":"log","id":id,"text":text,"phase":phase ?? "Событие Codex"]
                        entry["preview"]=preview
                        entry["command"]=command
                        self.send(entry)
                    }
                } else { DispatchQueue.main.async {self.emit(id,type,text)} }
            }
            // Let the CLI exit normally, but never block the next step on a hung shutdown.
            if end != .silent && end != .oversized {
                for _ in 0..<40 {
                    if !proc.isRunning {break}
                    Thread.sleep(forTimeInterval:0.05)
                }
            }
            let stillRunning=proc.isRunning
            let exitCode=stillRunning ? nil : proc.terminationStatus
            if stillRunning {stopRunner(proc)}
            let success=end == .completed && answered && (exitCode==nil || exitCode==0)
            let reason:String
            switch end {
            case .silent:reason="Нет событий от Codex 10 минут. Запуск остановлен."
            case .oversized:reason="Событие Codex превышает 32 МБ. Сократи объём вывода команды."
            default:reason=warning.isEmpty ? "Codex не подтвердил завершение ответа." : warning
            }
            let historyRejected = !success && replay?.rejectedToolHistory == true
            let detail=run.service.name+" · "+(historyRejected ? NanoReplay.historyError : reason)
            let failure=historyRejected ? "tool_history" : success ? nil : modelFailure(end,warning:warning)
            DispatchQueue.main.async {self.emit(id,success ? "done":"error",success ? "" : detail,failure:failure)}
        }
    }
}
signal(SIGPIPE,SIG_IGN)
MainActor.assumeIsolated {
let app=NSApplication.shared
let delegate=Relay()
app.setActivationPolicy(.regular)
app.delegate=delegate
withExtendedLifetime(delegate) { app.run() }
}
