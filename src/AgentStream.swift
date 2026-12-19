import Foundation
import Darwin

// One process per turn. Descendants can outlive the CLI and inherit its pipe.
// A terminal JSON event or process exit must not depend on every writer closing.
enum StreamEnd: Equatable { case completed, failed, closed, silent, oversized }

// Called only for unsuccessful runs. Keep provider/account errors terminal.
func modelFailure(_ end:StreamEnd, warning:String) -> String? {
    if end == .oversized { return nil }
    if !warning.isEmpty {
        if ["HTTP 502","HTTP 503","HTTP 504"].contains(where:warning.hasPrefix) { return "gateway" }
        if warning.hasPrefix("NanoGPT не завершил ответ.") { return "incomplete" }
        return nil
    }
    return end == .silent ? "timeout" : "incomplete"
}

struct AgentStream {
    var quietSeconds:TimeInterval=600
    var pollMs:Int32=250
    private func parse(_ line:Data, _ receive:(Obj)->Void) -> StreamEnd? {
        guard let json=try? JSONSerialization.jsonObject(with:line) as? Obj,
              let kind=json["type"] as? String else {return nil}
        receive(json)
        switch kind {
        case "turn.completed": return .completed
        case "turn.failed": return .failed
        default:return nil
        }
    }

    func read(_ output:FileHandle, process:Process, receive:(Obj)->Void) -> StreamEnd {
        var buffer=Data()
        var bytes=[UInt8](repeating:0,count:65536)
        var fd=pollfd(fd:output.fileDescriptor,events:Int16(POLLIN),revents:0)
        var last=ProcessInfo.processInfo.systemUptime
        defer {try? output.close()}
        while true {
            if ProcessInfo.processInfo.systemUptime-last>=quietSeconds {return .silent}
            let ready=poll(&fd,1,pollMs)
            if ready<0 && errno==EINTR {continue}
            if ready==0 && process.isRunning {continue}
            if ready<=0 || fd.revents & Int16(POLLNVAL) != 0 {break}
            let n=Darwin.read(fd.fd,&bytes,bytes.count)
            if n<0 && (errno==EINTR || errno==EAGAIN) {continue}
            if n<=0 {break}
            var start=0
            for i in 0..<n where bytes[i]==10 {
                buffer.append(contentsOf:bytes[start..<i])
                if let end=parse(buffer, { event in
                    if phaseFor(event) != nil || eventText(event) != nil {
                        last=ProcessInfo.processInfo.systemUptime
                    }
                    receive(event)
                }) {return end}
                buffer.removeAll(keepingCapacity:true)
                start=i+1
            }
            buffer.append(contentsOf:bytes[start..<n])
            if buffer.count>32*1024*1024 {return .oversized}
        }
        if !buffer.isEmpty,let end=parse(buffer,receive){return end}
        return .closed
    }
}

func stopRunner(_ process:Process) {
    guard process.isRunning else {return}
    process.terminate()
    DispatchQueue.global().asyncAfter(deadline:.now()+2){
        if process.isRunning { _=kill(process.processIdentifier,SIGKILL) }
    }
}

func phaseFor(_ event:Obj) -> String? {
    let kind=event["type"] as? String ?? ""
    switch kind {
    case "thread.started": return "Сессия Codex открыта"
    case "turn.started": return "Ожидание ответа модели"
    case "turn.completed": return "Завершение запроса"
    case "turn.failed": return "Ошибка запроса"
    default:break
    }
    guard let item=event["item"] as? Obj,let type=item["type"] as? String else {return nil}
    let done=kind=="item.completed"
    switch type {
    case "command_execution":return done ? "Ожидание продолжения" : "Выполняется команда"
    case "file_change":return done ? "Ожидание продолжения" : "Изменение файлов"
    case "web_search":return done ? "Поиск завершён" : "Поиск в интернете"
    case "mcp_tool_call","dynamic_tool_call","collab_tool_call":return done ? "Инструмент завершил работу" : "Вызов инструмента"
    case "todo_list":return "Обновление плана"
    case "reasoning":return done ? "Ожидание продолжения" : "Модель обрабатывает запрос"
    case "agent_message":return done ? nil : "Подготовка ответа"
    default:return nil
    }
}


// Batching is a scheduling hint for inspections, independent of OS permissions.
struct RunSlots {
    private(set) var ids=Set<String>()
    private var batch:String?
    mutating func reserve(_ id:String,readBatch:String?)->Bool {
        guard !id.isEmpty,!ids.contains(id),ids.count<3 else {return false}
        let group = readBatch?.isEmpty == false ? readBatch : nil
        guard ids.isEmpty || (group != nil && group==batch) else {return false}
        batch=group
        ids.insert(id)
        return true
    }
    mutating func release(_ id:String){
        ids.remove(id)
        if ids.isEmpty {batch=nil}
    }
}
