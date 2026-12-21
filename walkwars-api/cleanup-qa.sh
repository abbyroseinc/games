#!/bin/bash
# Removes throwaway test players (names starting "QA") and everything they own.
python3 - <<'PY'
import boto3
t = boto3.resource('dynamodb').Table('walkwars')
def scan(**kw):
    r = t.scan(**kw); yield from r['Items']
    while 'LastEvaluatedKey' in r: r = t.scan(ExclusiveStartKey=r['LastEvaluatedKey'], **kw); yield from r['Items']
from boto3.dynamodb.conditions import Attr
qa = [p for p in scan(FilterExpression=Attr('sk').eq('PROFILE') & Attr('bot').eq(False) & Attr('name').begins_with('QA'))]
ids = {p['id'] for p in qa}; n = 0
for p in qa: t.delete_item(Key={'pk': p['pk'], 'sk': 'PROFILE'}); n += 1
for it in scan(FilterExpression=Attr('id').is_in(list(ids)) | Attr('o').is_in(list(ids)) | Attr('uid').is_in(list(ids))) if ids else []:
    t.delete_item(Key={'pk': it['pk'], 'sk': it['sk']}); n += 1
print(f"removed {len(qa)} test players ({n} records)")
PY
