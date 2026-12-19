import Foundation
typealias Obj = [String:Any]

// Run the installed CLI against a disposable, offline Responses endpoint.
final class Fixture: URLProtocol {
    static var requests = 0
    static var incomplete = false
    static var desktop=false
    static var desktopAttempts=0
    static var summaries=0
    static let checkpoint="You are performing a CONTEXT CHECKPOINT COMPACTION. Create a handoff summary for another LLM that will resume the task."
    static var duplicate=false
    static var rejectHistory=false
    static var rejectContinuation=false
    static var statuses=[Int]()
    static var failedBody:Data?
    static var recoveries=0
    static var attempts=0
    static var retryAfter:String?
    override class func canInit(with request:URLRequest) -> Bool {true}
    override class func canonicalRequest(for request:URLRequest) -> URLRequest {request}
    override func stopLoading() {}
    static func output(_ n:Int) -> [Obj] {
        let id="call_\(n)"
        return [
            ["type":"reasoning","id":"rs_\(n)","summary":[],"encrypted_content":"opaque-\(n)","provider_field":"keep"],
            ["type":"function_call","id":"fc_\(n)","name":"exec_command","call_id":id,
             "arguments":"{\"cmd\":\"printf relay-fixture-\(n)\"}","status":"completed"]
        ]
    }
    override func startLoading(){
        precondition(request.url?.absoluteString=="https://api.nano-gpt.com/api/v1/responses")
        precondition(request.value(forHTTPHeaderField:"Authorization")=="Bearer fixture-only")
        var data=request.httpBody ?? Data()
        if let stream=request.httpBodyStream {
            stream.open();defer{stream.close()}
            var b=[UInt8](repeating:0,count:8192)
            while true {
                let n=stream.read(&b,maxLength:b.count)
                if n<=0 {break}
                data.append(contentsOf:b.prefix(n))
            }
        }
        let body=try! JSONSerialization.jsonObject(with:data) as! Obj
        if body.keys.contains("parallel_tool_calls") {
            print("FAIL: provider rejects parallel_tool_calls even when false")
            exit(1)
        }
        precondition(body["stream"] as? Bool==false && body["store"] as? Bool==false)
        precondition((body["include"] as? [String])?.contains("reasoning.encrypted_content")==true)
        precondition((body["reasoning"] as? Obj)?["summary"]==nil && body["previous_response_id"]==nil)
        let input=body["input"] as! [Obj]
        if Self.desktop {
            let tools=body["tools"] as! [Obj]
            if tools.isEmpty {
                Self.summaries+=1
                let prompt=input.last?["content"] as? [Obj]
                precondition(input.last?["role"] as? String=="user" && prompt?.first?["text"] as? String==Self.checkpoint)
                let prior=String(describing:input.dropLast())
                precondition(prior.contains("page loaded") && prior.contains("data:image/png;base64,AA=="))
                precondition(prior.contains("cua2") && !prior.contains(Self.checkpoint) && !prior.contains("Continue the original task"))
                let unsafe:Obj=["type":"function_call","name":"mcp__cua_repl__js","call_id":"unexpected","arguments":"{}"]
                let summary:Obj=["type":"message","role":"assistant","content":[["type":"output_text","text":"fixture summary"]]]
                respond(["id":"resp_summary","status":"completed","output":[Self.summaries==1 ? unsafe : summary]])
                return
            }
            precondition(tools.count==1 && tools[0]["name"] as? String=="mcp__cua_repl__js")
            Self.desktopAttempts+=1
            if Self.summaries==2 {
                precondition(input.count==1 && input.first?["content"] as? String=="fixture summary")
                respond(["id":"resp_resumed","status":"completed","output":[["type":"function_call","name":"mcp__cua_repl__js","call_id":"after","arguments":"{}"]]])
                return
            }
            if Self.desktopAttempts==2 {
                precondition(input.count==2 && input.first?["name"] as? String=="mcp__cua_repl__js")
                precondition(input.first?["namespace"]==nil && input.last?["output"] is [Obj])
                let http=HTTPURLResponse(url:request.url!,statusCode:422,httpVersion:nil,headerFields:nil)!
                client!.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
                client!.urlProtocol(self,didLoad:Data(#"{"code":"missing_tool_call_reasoning"}"#.utf8))
                client!.urlProtocolDidFinishLoading(self)
                return
            }
            if Self.desktopAttempts>2 {
                let parts=input.compactMap{$0["content"] as? [Obj]}.flatMap{$0}
                precondition(parts.contains{$0["image_url"] as? String=="data:image/png;base64,AA=="})
                precondition(String(describing:input).contains("page loaded"))
                precondition(!input.contains{$0["call_id"] != nil})
            }
            let tool=Self.desktopAttempts==4 ? "exec_command" : "mcp__cua_repl__js"
            let id=Self.desktopAttempts==1 ? "cua1" : "cua2"
            let args=id=="cua1" ? "{}" : Self.duplicate ? "{ }" : #"{"code":"read page"}"#
            let call:Obj=["type":"function_call","name":tool,"call_id":id,"arguments":args]
            respond(["id":"resp_computer","status":"completed","output":[call]])
            return
        }
        Self.attempts+=1
        if let prior=Self.failedBody {
            precondition(prior==data,"A retry changed the input history")
            Self.failedBody=nil
        }
        let status=Self.statuses.isEmpty ? 200 : Self.statuses.removeFirst()
        if status != 200 {
            if [502,503,504].contains(status) {Self.failedBody=data}
            if status==502 {Self.recoveries+=1}
            let http=HTTPURLResponse(url:request.url!,statusCode:status,httpVersion:nil,
                headerFields:Self.retryAfter.map{["Retry-After":$0]})!
            client!.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
            client!.urlProtocol(self,didLoad:Data("<html>fixture-only gateway failure</html>".utf8))
            client!.urlProtocolDidFinishLoading(self)
            return
        }
        if Self.incomplete {
            respond(["id":"resp_broken","status":"incomplete","output":Self.output(4)])
            return
        }
        precondition(!(body["tools"] as? [Obj] ?? []).isEmpty,"Tool availability must be preserved")
        let n=Self.requests
        let results=input.filter{($0["type"] as? String)=="function_call_output"}
        let expected=[0,2,3][n]
        let continuation=Self.rejectHistory && n>0 && results.isEmpty
        if continuation {
            precondition(!input.contains{["reasoning","function_call"].contains($0["type"] as? String ?? "")})
            let records=input.filter{$0["role"] as? String=="assistant"}
            let text=String(describing:records)
            precondition(!text.contains("opaque-") && !text.contains("private fixture detail"))
            precondition(String(describing:input).contains("offline fixture"))
            for i in 0..<expected {
                precondition(text.contains("call_\(i)") && text.contains("exec_command"))
                precondition(text.components(separatedBy:"relay-fixture-\(i)").count>=3,"lost command or result")
            }
        } else {
            precondition(results.count==expected)
            for i in 0..<expected {
                let j=input.firstIndex{$0["call_id"] as? String=="call_\(i)"}!
                precondition(NSArray(array:Array(input[(j-1)...j])).isEqual(to:Self.output(i)))
                let result=results.first{$0["call_id"] as? String=="call_\(i)"}
                precondition(String(describing:result?["output"]).contains("relay-fixture-\(i)"))
            }
        }
        if Self.rejectHistory && n==1 && (!continuation || Self.rejectContinuation) {
            let http=HTTPURLResponse(url:request.url!,statusCode:400,httpVersion:nil,headerFields:["Content-Type":"application/json"])!
            client!.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
            client!.urlProtocol(self,didLoad:Data(#"{"error":{"code":"missing_tool_call_reasoning","message":"private fixture detail"}}"#.utf8))
            client!.urlProtocolDidFinishLoading(self)
            return
        }
        Self.requests+=1
        let output:[Obj]=n==0 ? Self.output(0)+Self.output(1) : n==1 ? Self.output(2) : [["type":"message","role":"assistant","id":"msg_done","content":[["type":"output_text","text":"fixture done"]]]]
        let response:Obj=["id":"resp_\(n)","object":"response","status":"completed","output":output,
                          "usage":["input_tokens":10,"output_tokens":5,"total_tokens":15]]
        respond(response)
    }
    private func respond(_ response:Obj){
        let http=HTTPURLResponse(url:request.url!,statusCode:200,httpVersion:nil,headerFields:["Content-Type":"application/json"])!
        client!.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
        client!.urlProtocol(self,didLoad:try! JSONSerialization.data(withJSONObject:response))
        client!.urlProtocolDidFinishLoading(self)
    }
}

@main struct Probe {
    static func main() async throws {
        let config=URLSessionConfiguration.ephemeral
        config.protocolClasses=[Fixture.self]
        let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
        defer {try? FileManager.default.removeItem(at:root)}
        let model=CommandLine.arguments.count>2 ? CommandLine.arguments[2] : "deepseek/deepseek-v4.1-flash-1214-uncensored:thinking"
        let aborted=try NanoReplay(model:model,key:"fixture-only",configuration:config)
        aborted.stop()
        do {_=try await aborted.start();fatalError("cancelled listener started")} catch {}
        let bridge=try NanoReplay(model:model,key:"fixture-only",configuration:config)
        defer {bridge.stop()}
        let port=try await bridge.start()
        let (delays,signal)=AsyncStream.makeStream(of:String.self)
        var backoff=delays.makeAsyncIterator()
        let second=try NanoReplay(model:model,key:"fixture-only",configuration:config){ message in
            if message.contains("через") {signal.yield(message)}
        }
        let secondPort=try await second.start()
        defer {second.stop()}
        precondition(port != secondPort && bridge.token != second.token)
        let session=URLSession(configuration:.ephemeral)
        defer {session.invalidateAndCancel()}
        // Check the CUA adapter without granting a test model a real desktop.
        for duplicate in [false,true] {
            Fixture.desktopAttempts=0
            Fixture.summaries=0
            Fixture.duplicate=duplicate
            let desktop=try NanoReplay(model:model,key:"fixture-only",computerUse:true,configuration:config)
            defer {desktop.stop()}
            let desktopPort=try await desktop.start()
            Fixture.desktop=true
            defer {Fixture.desktop=false}
            func submit(_ tools:[Obj],_ input:[Obj]=[]) async throws -> (Int,String) {
                var test=URLRequest(url:URL(string:"http://127.0.0.1:\(desktopPort)/v1/responses")!)
                test.httpMethod="POST"
                test.httpBody=try JSONSerialization.data(withJSONObject:["model":model,"input":input,"tools":tools] as Obj)
                test.setValue("Bearer "+desktop.token,forHTTPHeaderField:"Authorization")
                let (data,http)=try await session.data(for:test)
                return ((http as! HTTPURLResponse).statusCode,String(decoding:data,as:UTF8.self))
            }
            let prompt:Obj=["type":"message","role":"user","content":[["type":"input_text","text":Fixture.checkpoint]]]
            let missing=try await submit([],[prompt])
            precondition(missing.0==400 && missing.1.contains("Computer Use"))
            let tools:[Obj]=[["name":"exec_command"],["name":"mcp__cua_repl","type":"namespace","tools":[["type":"function","name":"js"]]]]
            let call=try await submit(tools)
            precondition(call.0==200 && call.1.contains("mcp__cua_repl") && !call.1.contains("mcp__cua_repl__js"))
            let parts:[Obj]=[["type":"input_text","text":"page loaded"],["type":"input_image","image_url":"data:image/png;base64,AA=="]]
            let recovered=try await submit(tools,[["type":"function_call_output","call_id":"cua1","output":parts]])
            if duplicate {
                guard recovered.0==400,desktop.rejectedToolHistory,!recovered.1.contains("cua2") else {
                    print("FAIL: recovery sent duplicate action with new ID");exit(1)
                }
                print("PASS: blocked repeat action with a new call ID during recovery.")
                continue
            }
            precondition(recovered.0==200 && recovered.1.contains("cua2") && !recovered.1.contains("cua1"))
            let blocked=try await submit(tools,[["type":"function_call_output","call_id":"cua1","output":parts],["type":"function_call_output","call_id":"cua2","output":"ok"]])
            precondition(Fixture.desktopAttempts==4 && !desktop.rejectedToolHistory)
            precondition(blocked.0==400 && !blocked.1.contains("exec_command"))
            print("PASS: direct Computer Use only, namespace mapping, replay and blocked shell.")
            let result:Obj=["type":"function_call_output","call_id":"cua2","output":"ok"]
            let unmatched=try await submit([],[prompt])
            precondition(unmatched.0==400 && Fixture.summaries==0)
            let lost=try await submit([],[result])
            precondition(lost.0==400 && Fixture.summaries==0)
            let unsafe=try await submit([],[result,prompt])
            guard Fixture.summaries==1,unsafe.0==400,!unsafe.1.contains("unexpected") else {
                print("FAIL: expected a tool-free checkpoint with blocked action, got",unsafe);exit(1)
            }
            let summary=try await submit([],[result,prompt])
            precondition(summary.0==200 && summary.1.contains("fixture summary"))
            let resumed=try await submit(tools,[["role":"user","content":"fixture summary"]])
            precondition(resumed.0==200 && resumed.1.contains("after") && resumed.1.contains("mcp__cua_repl"))
            print("PASS: tool-free checkpoint preserves transcript and screenshots, blocks actions, resumes Computer Use with fresh context.")
        }
        var request=URLRequest(url:URL(string:"http://127.0.0.1:\(secondPort)/v1/responses")!)
        request.httpMethod="POST"
        request.httpBody=try JSONSerialization.data(withJSONObject:["model":model,"input":[]] as Obj)
        request.timeoutInterval=3
        request.setValue("Bearer "+bridge.token,forHTTPHeaderField:"Authorization")
        let wrong=try? await session.data(for:request)
        precondition(wrong==nil && Fixture.requests==0)
        request.setValue("Bearer "+second.token,forHTTPHeaderField:"Authorization")
        request.httpBody=Data("{}".utf8)
        let (_,status)=try await session.data(for:request)
        precondition((status as? HTTPURLResponse)?.statusCode==400 && Fixture.requests==0)
        Fixture.incomplete=true
        for flag in [false,true] {
            request.httpBody=try JSONSerialization.data(withJSONObject:["model":model,"input":[],"parallel_tool_calls":flag] as Obj)
            let (failure,http)=try await session.data(for:request)
            precondition((http as? HTTPURLResponse)?.statusCode==400)
            precondition(!String(decoding:failure,as:UTF8.self).contains("relay-fixture"))
        }
        print("PASS: parallel_tool_calls omitted for both true and false.")
        Fixture.incomplete=false
        print("PASS: cancellation, per-run authorization, malformed input and incomplete output rejected before execution.")
        request.timeoutInterval=15
        func checkFailure(_ codes:[Int],_ status:Int,delay:String?=nil) async throws -> String {
            Fixture.statuses=codes
            Fixture.retryAfter=delay
            let count=Fixture.attempts
            let (data,http)=try await session.data(for:request)
            precondition((http as? HTTPURLResponse)?.statusCode==400)
            precondition(Fixture.attempts-count==codes.count && Fixture.statuses.isEmpty)
            let message=nanoErrorMessage(String(decoding:data,as:UTF8.self))
            precondition(message.hasPrefix("HTTP \(status)") && !message.contains("fixture-only") && !message.contains("html"))
            Fixture.failedBody=nil
            Fixture.retryAfter=nil
            return message
        }
        let exhausted=try await checkFailure([502,503,504],504)
        precondition(exhausted.contains("Попыток — 3") && exhausted.contains(model))
        _=try await checkFailure([503],503,delay:"120")
        for code in [400,401,402,403,429] {_=try await checkFailure([code],code)}
        print("PASS: bounded 502/503/504 recovery, long Retry-After, non-retryable errors and readable messages.")
        // Stop while the first backoff timer is pending. No new request may be billed.
        let firstDelay=await backoff.next(),secondDelay=await backoff.next()
        precondition(firstDelay?.contains("через 2 с")==true && secondDelay?.contains("через 5 с")==true)
        Fixture.statuses=[502,502]
        let count=Fixture.attempts
        let cancel=session.dataTask(with:request)
        cancel.resume()
        let scheduled=await backoff.next()
        precondition(scheduled?.contains("HTTP 502")==true)
        signal.finish()
        second.stop()
        try await Task.sleep(nanoseconds:2_250_000_000)
        precondition(Fixture.attempts==count+1)
        cancel.cancel()
        print("PASS: cancellation during backoff removes the scheduled request.")
        Fixture.failedBody=nil
        Fixture.recoveries=0
        Fixture.statuses=[200,502,200,200]
        let body:Obj=["provider":"nano","model":model,"permission":"read","folder":"","additional":[String](),"system":"Local test","prompt":"offline fixture"]
        func runCLI(_ bridge:NanoReplay,_ port:UInt16) throws -> (Int32,String) {
            let run=try AgentRun(body,storage:root,replayPort:port)
            let cli=CommandLine.arguments[1]
            let proc=try run.process(cli:cli,environment:["HOME":root.path,"PATH":"/usr/bin:/bin:/usr/sbin:/sbin"],key:bridge.token,storage:root)
            precondition(!proc.arguments!.joined().contains("fixture-only") && !proc.environment!.values.contains("fixture-only"))
            let input=Pipe(),output=Pipe()
            proc.standardInput=input;proc.standardOutput=output;proc.standardError=FileHandle.nullDevice
            try proc.run()
            try input.fileHandleForWriting.write(contentsOf:run.input)
            try input.fileHandleForWriting.close()
            let result=String(decoding:output.fileHandleForReading.readDataToEndOfFile(),as:UTF8.self)
            proc.waitUntilExit()
            return (proc.terminationStatus,result)
        }
        let (statusCode,result)=try runCLI(bridge,port)
        guard statusCode==0,Fixture.requests==3,Fixture.recoveries==1,result.contains("fixture done"),!result.contains("opaque-") else {
            print("FAIL: \(Fixture.requests) requests, CLI exit \(statusCode)")
            print(result.suffix(600));exit(1)
        }
        print("PASS: real CLI, HTTP 502 after tools, byte-identical retry, three local tool calls in two rounds, complete stateless replay, no duplicate execution or provider credentials in CLI.")
        // Reject the next request after two real local printf calls, despite
        // the complete output being replayed. Never rerun either tool.
        Fixture.rejectHistory=true
        for rejectAgain in [false,true] {
            let run=try NanoReplay(model:model,key:"fixture-only",configuration:config)
            defer {run.stop()}
            let port=try await run.start()
            Fixture.requests=0
            Fixture.rejectContinuation=rejectAgain
            let before=Fixture.attempts
            let (status,result)=try runCLI(run,port)
            let events=result.split(separator:"\n").compactMap {try? JSONSerialization.jsonObject(with:Data($0.utf8)) as? Obj}
            let completed=events.filter {($0["type"] as? String)=="item.completed" && (($0["item"] as? Obj)?["type"] as? String)=="command_execution"}
            guard (status==0) == !rejectAgain, result.contains("fixture done") == !rejectAgain else {
                print("FAIL: same-run continuation, rejectAgain=\(rejectAgain), HTTP attempts=\(Fixture.attempts-before), commands=\(completed.count)");exit(1)
            }
            precondition(completed.count==(rejectAgain ? 2 : 3) && Fixture.attempts-before==(rejectAgain ? 3 : 4))
            precondition(!result.contains("private fixture detail") && !result.contains("opaque-"))
            precondition(run.rejectedToolHistory==rejectAgain && !bridge.rejectedToolHistory)
        }
        print("PASS: missing_tool_call_reasoning after two calls, same-run continuation, bounded failure, no duplicate execution.")
    }
}
