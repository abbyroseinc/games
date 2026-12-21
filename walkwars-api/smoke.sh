#!/bin/bash
# Live check of the WalkWars API: signs up a throwaway player, claims a zone, reads boards, then deletes the player.
U=$(aws lambda get-function-url-config --function-name walkwars-api --query FunctionUrl --output text); U=${U%/}
R=$(curl -fsS -X POST "$U/v1/register" -H 'content-type: application/json' -d '{"name":"QA check","cc":"US","crew":"blue","lat":40.3349,"lng":-74.5996}')
echo "register: $R"
T=$(echo "$R" | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])'); ID=$(echo "$R" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
H=$(python3 -c 'import math;R=6378137;lat,lng=40.3349,-74.5996;x=R*lng*math.pi/180;y=R*math.log(math.tan(math.pi/4+lat*math.pi/360));q=(math.sqrt(3)/3*x-y/3)/50;r=(2/3*y)/50;X,Z=q,r;Y=-X-Z;rx,ry,rz=round(X),round(Y),round(Z);dx,dy,dz=abs(rx-X),abs(ry-Y),abs(rz-Z)
if dx>dy and dx>dz: rx=-ry-rz
elif dy>dz: ry=-rx-rz
else: rz=-rx-ry
print(f"{rx},{rz}")')
echo "sync: $(curl -fsS -X POST "$U/v1/sync" -H "authorization: Bearer $T" -H 'content-type: application/json' -d "{\"lat\":40.3349,\"lng\":-74.5996,\"claims\":[\"$H\"],\"weekPts\":50}")"
echo "area board: $(curl -fsS "$U/v1/leaderboard?scope=area" -H "authorization: Bearer $T" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(len(d["rows"]),"players, me #",d["me"]["rank"],"| top:",", ".join(r["n"]+(" (bot)" if r["b"] else "")+" "+r["cc"] for r in d["rows"][:4]))')"
echo "world board: $(curl -fsS "$U/v1/leaderboard?scope=world" -H "authorization: Bearer $T" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["size"],"players worldwide, me #",d["me"]["rank"])')"
TQ=${H%,*}; TR=${H#*,}; TILE=$(python3 -c "import math;print(f'{math.floor($TQ/32)}_{math.floor($TR/32)}')")
echo "zones near: $(curl -fsS "$U/v1/zones?tiles=$TILE" -H "authorization: Bearer $T" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(len(d["zones"]),"zones in my tile")')"
echo "tick: $(aws lambda invoke --function-name walkwars-api --cli-binary-format raw-in-base64-out --payload '{"tick":true}' /tmp/t.json >/dev/null; cat /tmp/t.json)"
# clean up the throwaway player
aws dynamodb delete-item --table-name walkwars --key "{\"pk\":{\"S\":\"P#$ID\"},\"sk\":{\"S\":\"PROFILE\"}}"
aws dynamodb delete-item --table-name walkwars --key "{\"pk\":{\"S\":\"PT#$TILE\"},\"sk\":{\"S\":\"P#$ID\"}}"
aws dynamodb delete-item --table-name walkwars --key "{\"pk\":{\"S\":\"TOK#$T\"},\"sk\":{\"S\":\"T\"}}"
aws dynamodb delete-item --table-name walkwars --key "{\"pk\":{\"S\":\"T#$TILE\"},\"sk\":{\"S\":\"H#$H\"}}"
echo "cleaned up test player"
