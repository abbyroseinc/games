#!/bin/bash
# WalkWars API: sets up (or updates) the server in this AWS account. Run in AWS CloudShell.
set -euo pipefail
REGION=${AWS_REGION:-us-east-1}
ACC=$(aws sts get-caller-identity --query Account --output text)
TABLE=walkwars; BUCKET=walkwars-reports-$ACC-$REGION; FN=walkwars-api; ROLE=walkwars-api-role
SRC=https://raw.githubusercontent.com/abbyroseinc/games/${REF:-main}/walkwars-api
WORK=$(mktemp -d); cd "$WORK"
curl -fsSL "$SRC/index.mjs?t=$(date +%s)" -o index.mjs
echo "== Region $REGION, account $ACC"

echo "== Database"
if ! aws dynamodb describe-table --table-name $TABLE >/dev/null 2>&1; then
  aws dynamodb create-table --table-name $TABLE --billing-mode PAY_PER_REQUEST \
    --attribute-definitions AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S AttributeName=g1pk,AttributeType=S AttributeName=g1sk,AttributeType=N AttributeName=g2pk,AttributeType=S AttributeName=g2sk,AttributeType=N \
    --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE \
    --global-secondary-indexes '[{"IndexName":"g1i","KeySchema":[{"AttributeName":"g1pk","KeyType":"HASH"},{"AttributeName":"g1sk","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"g2i","KeySchema":[{"AttributeName":"g2pk","KeyType":"HASH"},{"AttributeName":"g2sk","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' >/dev/null
  aws dynamodb wait table-exists --table-name $TABLE
fi

echo "== Photo storage (private, photos deleted after 30 days)"
if ! aws s3api head-bucket --bucket $BUCKET 2>/dev/null; then
  if [ "$REGION" = "us-east-1" ]; then aws s3api create-bucket --bucket $BUCKET >/dev/null; else aws s3api create-bucket --bucket $BUCKET --create-bucket-configuration LocationConstraint=$REGION >/dev/null; fi
fi
aws s3api put-public-access-block --bucket $BUCKET --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-lifecycle-configuration --bucket $BUCKET --lifecycle-configuration '{"Rules":[{"ID":"delete-report-photos","Status":"Enabled","Filter":{"Prefix":"reports/"},"Expiration":{"Days":30}}]}'

echo "== Permissions"
if ! aws iam get-role --role-name $ROLE >/dev/null 2>&1; then
  aws iam create-role --role-name $ROLE --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  NEWROLE=1
fi
aws iam put-role-policy --role-name $ROLE --policy-name walkwars-api --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[
 {\"Effect\":\"Allow\",\"Action\":[\"dynamodb:GetItem\",\"dynamodb:PutItem\",\"dynamodb:DeleteItem\",\"dynamodb:Query\"],\"Resource\":[\"arn:aws:dynamodb:$REGION:$ACC:table/$TABLE\",\"arn:aws:dynamodb:$REGION:$ACC:table/$TABLE/index/*\"]},
 {\"Effect\":\"Allow\",\"Action\":[\"s3:PutObject\"],\"Resource\":\"arn:aws:s3:::$BUCKET/reports/*\"},
 {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"*\"}]}"
[ "${NEWROLE:-}" = "1" ] && { echo "   waiting for the new role to be ready..."; sleep 12; }

echo "== Function"
zip -q fn.zip index.mjs
if aws lambda get-function --function-name $FN >/dev/null 2>&1; then
  aws lambda update-function-code --function-name $FN --zip-file fileb://fn.zip >/dev/null
  aws lambda wait function-updated --function-name $FN
else
  aws lambda create-function --function-name $FN --runtime nodejs20.x --architectures arm64 --handler index.handler \
    --role arn:aws:iam::$ACC:role/$ROLE --zip-file fileb://fn.zip --timeout 300 --memory-size 512 \
    --environment "Variables={TABLE=$TABLE,BUCKET=$BUCKET}" >/dev/null
  aws lambda wait function-active --function-name $FN
fi

echo "== Public web address"
if ! aws lambda get-function-url-config --function-name $FN >/dev/null 2>&1; then
  aws lambda create-function-url-config --function-name $FN --auth-type NONE \
    --cors '{"AllowOrigins":["*"],"AllowMethods":["GET","POST"],"AllowHeaders":["content-type","authorization"],"MaxAge":3600}' >/dev/null
  aws lambda add-permission --function-name $FN --statement-id public-url --action lambda:InvokeFunctionUrl --principal '*' --function-url-auth-type NONE >/dev/null
  aws lambda add-permission --function-name $FN --statement-id public-url-invoke --action lambda:InvokeFunction --principal '*' --invoked-via-function-url >/dev/null 2>&1 || true
fi
URL=$(aws lambda get-function-url-config --function-name $FN --query FunctionUrl --output text)

echo "== Computer players move every 30 minutes"
aws events put-rule --name walkwars-tick --schedule-expression 'rate(30 minutes)' >/dev/null
aws lambda add-permission --function-name $FN --statement-id tick --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn arn:aws:events:$REGION:$ACC:rule/walkwars-tick >/dev/null 2>&1 || true
aws events put-targets --rule walkwars-tick --targets "Id=1,Arn=arn:aws:lambda:$REGION:$ACC:function:$FN,Input='{\"tick\":true}'" >/dev/null

echo "== Seeding computer players worldwide (first run only)"
aws lambda update-function-configuration --function-name $FN --timeout 300 >/dev/null 2>&1 || true; aws lambda wait function-updated --function-name $FN
for i in 1 2 3 4 5 6; do
  aws lambda invoke --function-name $FN --cli-read-timeout 0 --cli-binary-format raw-in-base64-out --payload '{"seedWorld":true}' seed.json >/dev/null; cat seed.json; echo
  grep -q '"more":true' seed.json || break
done

echo "== Health check"
curl -fsS "${URL}v1/health"; echo
echo
echo "WALKWARS_API=$URL"
