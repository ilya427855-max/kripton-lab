using System;
using System.Net;
using System.Text;
using System.Threading;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

public class CPHInline
{
    private const string Endpoint = "https://kripton-lab-admin.ilya427855.workers.dev/v7/bot";
    private Timer timer;
    private static readonly object Gate = new object();
    private static readonly Dictionary<string, long> Activity = new Dictionary<string, long>();
    private static long pulse;
    private static long Seconds() { return DateTimeOffset.UtcNow.ToUnixTimeSeconds(); }

    public void Init()
    {
        timer = new Timer(state => {
            try { Post(new JObject {  {"type","heartbeat" } }); }
            catch { CPH.LogWarn("KR36 heartbeat unavailable"); }
        }, null, 0, 25000);
    }
    public void Dispose() { if (timer != null) timer.Dispose(); }

    private JObject Post(JObject body)
    {
        string key = CPH.GetGlobalVar<string>("kr36_bot_token", true);
        if (String.IsNullOrEmpty(key) || key.Length < 48) return null;
        for (int attempt=0; attempt<2; attempt++) {
            body["nonce"] = Guid.NewGuid().ToString("N");
            body["time"] = Seconds();
            byte[] bytes = Encoding.UTF8.GetBytes(body.ToString(Formatting.None));
            var req = (HttpWebRequest)WebRequest.Create(Endpoint);
            req.Method="POST"; req.Timeout=4500; req.ReadWriteTimeout=4500;
            req.AllowAutoRedirect=false; req.ContentType="application/json";
            req.Headers["Authorization"]="Bearer "+key;
            try {
                using (var stream = req.GetRequestStream()) stream.Write(bytes,0,bytes.Length);
                using (var res = req.GetResponse())
                using (var reader = new System.IO.StreamReader(res.GetResponseStream()))
                    return JObject.Parse(reader.ReadToEnd());
            } catch (WebException ex) {
                if (ex.Response != null) { ex.Response.Close(); return null; }
                if (attempt == 0) Thread.Sleep(300);
            }
        }
        return null;
    }
    private string Arg(string name)
    {
        string value;
        return CPH.TryGetArg<string>(name, out value) ? value ?? "" : "";
    }
    public bool Execute()
    {
        try {
            string type=Arg("kr36Type");
            if (type=="stop") { Post(new JObject { {"type","stop"} }); return true; }
            string id=Arg("msgId");
            if (id.Length==0) id=Arg("eventId");
            if (id.Length==0) id=Arg("messageId");
            if (!Regex.IsMatch(id, "^[A-Za-z0-9_-]{8,96}$")) return false;
            if (Regex.IsMatch(type, "^(raid|gift|sub|redeem|follow)$")) {
                Post(new JObject { {"type",type},{"event",id} });return true;
            }
            string uid=Arg("userId"), login=Arg("userName").ToLowerInvariant();
            if (uid=="" || login=="" || login=="kriptonilya36" || login==Arg("botUserName").ToLowerInvariant() ||
                uid==CPH.GetGlobalVar<string>("kr36_bot_id",true)) return true;
            string msg=Arg("message").Trim();
            if (msg.Length==0 || msg.StartsWith("/") || msg.StartsWith("@")) return true;
            var b=new JObject { {"uid",uid},{"login",login},{"event",id} };
            if (msg.StartsWith("!")) {
                var parts=msg.Split(new char[]{' '},2,StringSplitOptions.RemoveEmptyEntries);
                b["type"]="command";b["command"]=parts[0].ToLowerInvariant();
                if (parts.Length==2 && parts[0].ToLowerInvariant()=="!вклад" && Regex.IsMatch(parts[1],"^(36|ядро|север|юг)$")) b["choice"]=parts[1];
                else if (parts.Length==2 && !Regex.IsMatch(parts[0],"^!(крафт|рынок|титул|значок|код)$")) return true;
            } else {
                if (!Regex.IsMatch(msg,@"[\p{L}\p{N}]{2}") || Regex.IsMatch(msg,@"(.)\1{6}|https?://")) return true;
                long now=Seconds();
                lock(Gate) {
                    if (Activity.Count>5000) Activity.Clear();
                    bool eligible=!Activity.ContainsKey(uid)||Activity[uid]+600<=now;
                    if (!eligible && now-pulse<5) return true;
                    if(eligible) Activity[uid]=now;
                    b["qualified"]=eligible;pulse=now;
                }
                b["type"]="chat";
            }
            var response=Post(b);
            if (response!=null && response["reply"]!=null && b["type"].ToString()=="command")
                CPH.SendMessage(response["reply"].ToString(),true,true);
            return true;
        } catch { CPH.LogWarn("KR36 event unavailable");return false; }
    }
}
