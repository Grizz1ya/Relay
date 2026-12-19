import AppKit
import WebKit
class Probe:NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    var web: WKWebView!
    var ready=false
    func start(){
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"relay")
        web=WKWebView(frame:NSRect(x:0,y:0,width:1250,height:800),configuration:config)
        web.navigationDelegate=self
        let file=URL(fileURLWithPath:CommandLine.arguments[1])
        web.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
        if let m=message.body as? [String:Any],m["action"] as? String=="ready" {ready=true}
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        guard ready else {print("FAIL missing ready");exit(1)}
        let js = """
        (()=>{
          receive({type:'load',state:{chats:[]}});
          receive({type:'config',auth:'ChatGPT',cli:true,key:false,nanoPending:false});
          if(chat.agents.length||$('count').textContent!=='0'||$('mode').innerText.trim()!=='Авто')throw Error('empty');
          receive({type:'codexCatalog',rows:[{id:'gpt-6.3-astra'},{id:'test-id',name:'Test Model'}]});
          $('mode').click();
          $('choiceSearch').value='test-id';
          $('choiceSearch').dispatchEvent(new Event('input'));
          document.querySelector('#choices [data-act="useModel"]').click();
          if(chat.agents.length||selected().model!=='test-id')throw Error('model');
          if(document.querySelector('[data-act="autoSettings"]'))throw Error('obsolete Auto settings');
          receive({type:'config',auth:'ChatGPT',cli:true,key:true,nanoPending:false});
          $('question').value='Проверить';
          $('send').click();
          if(!busy?.intent||activeRuns.size!==1)throw Error('missing intent');
          complete({id:busy.id,mode:'task',relation:'new',rule:'keep',readOnly:false,complex:false,sensitive:false,skills:[]});
          if($('modal').open||busy?.agent.model!=='test-id'||busy?.agent.provider!=='codex'||!busy.runs.size)throw Error('NanoGPT prompt');
          const c=chat;
          function complete(value) {
            const id=[...activeRuns.keys()][0];
            receive({type:'message',id,text:typeof value==='string'?value:JSON.stringify(value)});
            receive({type:'done',id})
          }
          complete({action:'delegate',review:'Проверить результат',tasks:[{name:'Пётр',role:'Ревьюер',task:'Сверить строки',provider:'nano',model:banks.nano[0][0],why:'Проверка кода'}]})
          document.querySelector('#agents .agent').click();
          if(!$('feed').innerText.includes('NanoGPT')||!$('feed').innerText.includes('Проверка кода')||!inspected||!$('feed').innerText.includes('Сверить строки'))throw Error('agent');
          document.querySelector('.new').click();
          complete('Результат 42')
          complete({action:'finish',review:'Всё верно',checks:[{agent:1,pass:true,reason:'Сверено'}],answer:'|A|B|\\n|---|---|\\n|1|2|\\n\\n- Успешно'})
          if(chat===c||busy||!c.unread||jobs.size)throw Error('routing');
          navigate('chat',c.id);
          if(!document.querySelector('.content table')||!document.querySelector('.content ul'))throw Error('markdown');
          c.access='full';
          c.title='Очень длинное название диалога для проверки прокрутки в боковой панели';
          document.querySelector('#feed [data-act="branch"]').click()
          if(chat===c||busy||chat.msgs.at(-1)===c.msgs.at(-1)||selected().model!=='test-id'||!document.querySelector('.content table'))throw Error('branch')
          if($('modal').open||accessFor()!=='full'||!$('permissions').innerText.includes('Полный доступ'))throw Error('branch access')
          const row=document.querySelector('.hist.active')
          row.dispatchEvent(new Event('pointerenter'))
          if(!row.querySelector('.chatTitle .marquee'))throw Error('long chat title')
          document.querySelector('[data-act="branchSource"]').click()
          if(chat!==c)throw Error('branch origin')
          return 'PASS: WebKit, native bridge, dynamic specialist, background verification, Markdown and branching'
        })()
        """
        web.evaluateJavaScript(js){result,error in
            print(result ?? error ?? "Missing result")
            exit(error == nil ? 0 : 1)
        }
    }
}
let app=NSApplication.shared
app.setActivationPolicy(.prohibited)
let probe=Probe()
probe.start()
DispatchQueue.main.asyncAfter(deadline:.now()+20){print("timeout");exit(1)}
app.run()
