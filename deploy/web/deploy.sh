#!/usr/bin/env bash
# 目标机只需 Bash、基础系统命令、Docker 和 Compose。禁止执行包内生成的 Shell 片段。
set -euo pipefail
umask 077

die() { printf '%s\n' "$*" >&2; exit 1; }
usage() {
    echo 'deploy.sh <install|load|check-package|check|init-ca|issue|import|check-cert|nacos|plan|apply|status|verify|renew|rollback>'
    echo '  --sha256 <web.json SHA-256> [--config frontend.yaml] [--state DIR] [--bundle DIR]'
    echo '  [--ca-dir DIR] [--cert ID] [--days N] [--min-days N] [--chain PEM --key PEM --roots PEM]'
    echo '  [--nacos FILE] [--output FILE] [--timeout N] [--swarm]'
}
action=${1:-help}
case "$action" in
    -h|--help|help) usage; exit 0 ;;
    install|load|check-package|check|init-ca|issue|import|check-cert|nacos|plan|apply|status|verify|renew|rollback) ;;
    *) usage; exit 2 ;;
esac
shift
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
bundle=$here
expected=${INGOT_WEB_SHA256:-}
config=${INGOT_WEB_CONFIG:-/etc/ingot-web/frontend.yaml}
state=${INGOT_WEB_STATE:-}
ca=${INGOT_WEB_CA_DIR:-}
cert=${INGOT_CERT_VERSION:-}
chain='' key='' roots='' nacos='' output='' days=90 minimum=0 timeout=60 swarm=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --swarm) swarm=1; shift; continue ;;
        --bundle) bundle=$2 ;; --sha256) expected=$2 ;; --config) config=$2 ;;
        --state) state=$2 ;; --cert) cert=$2 ;; --ca-dir) ca=$2 ;;
        --days) days=$2 ;; --min-days) minimum=$2 ;; --timeout) timeout=$2 ;;
        --chain) chain=$2 ;; --key) key=$2 ;; --roots) roots=$2 ;;
        --nacos) nacos=$2 ;; --output) output=$2 ;;
        *) die "未知参数 $1" ;;
    esac
    shift 2
done

# 在执行工具镜像之前，从独立核准的清单中取出镜像索引及入口的摘要。
checksum() {
    local result
    if command -v sha256sum >/dev/null; then result=$(sha256sum < "$1")
    else result=$(shasum -a 256 < "$1"); fi
    printf '%s\n' "${result%% *}"
}
verify_file() {
    [[ $2 =~ ^[0-9a-f]{64}$ && -f $1 && ! -L $1 && $(checksum "$1") == "$2" ]] || die "文件缺失或摘要不符 $1"
}
plain_file() {
    [[ -f "$1" && ! -L "$1" && "$1" != *,* ]] || die "需要常规文件 $1"
    printf '%s/%s\n' "$(cd -- "$(dirname -- "$1")" && pwd -P)" "$(basename -- "$1")"
}
bundle=$(cd -- "$bundle" && pwd -P)
[[ $bundle != *,* && ! -L $bundle/images ]] || die '制品路径无效'
[[ $expected =~ ^[0-9a-f]{64}$ ]] || die '请使用 --sha256 或 INGOT_WEB_SHA256 指定独立核准的 web.json 摘要'
verify_file "$bundle/web.json" "$expected"
# 只匹配发布器写出的固定字段和整行十六进制摘要，不求值 JSON 内容。
index_hash=$(sed -n 's/^ *"images\.tsv": "\([0-9a-f]*\)"[,]*$/\1/p' "$bundle/web.json")
script_hash=$(sed -n 's/^ *"deploy\.sh": "\([0-9a-f]*\)"[,]*$/\1/p' "$bundle/web.json")
verify_file "$bundle/images.tsv" "$index_hash"
verify_file "$bundle/deploy.sh" "$script_hash"

# 工具按不可变 ID 运行。离线包只允许载入指定 TAR，在线只允许按摘要拉取。
inspect_fmt='{{index .Config.Labels "org.ingot.web"}}|{{.Id}}|{{.Architecture}}|{{.Os}}|{{index .Config.Labels "org.ingot.trust"}}|{{index .Config.Labels "org.ingot.payload"}}'
ensure_image() {
    local name=$1 transport=$2 arch=$3 ref=$4 id=$5 cfg=$6 hash=$7 file actual label cpu os rest
    [[ $name =~ ^(tools|platform|tenant|ingress)$ && $arch =~ ^(arm64|amd64)$ ]] || die '镜像索引无效'
    if [[ $transport == pack ]]; then
        [[ $ref =~ ^ingot-(web-tools|admin|admin-platform|ingress):[a-zA-Z0-9_.-]+$ ]] || die '镜像标签无效'
        file="$bundle/images/$name.tar"
        verify_file "$file" "$hash"
        if ! docker image inspect "$ref" >/dev/null 2>&1; then docker load -i "$file" >&2; fi
    else
        [[ $transport == push && $ref =~ ^[a-z0-9][a-z0-9._:/-]*@sha256:[0-9a-f]{64}$ ]] || die '需要固定的在线镜像摘要'
        if ! docker image inspect "$ref" >/dev/null 2>&1; then docker pull --platform "linux/$arch" "$ref" >&2; fi
    fi
    info=$(docker image inspect --format "$inspect_fmt" "$ref")
    IFS='|' read -r label actual cpu os rest <<< "$info"
    [[ $label == "$name" && $cpu == "$arch" && $os == linux && $actual =~ ^sha256:[0-9a-f]{64}$ ]] || die '镜像类型或架构不符'
    if [[ $transport == pack && $actual != "$id" && $actual != "$cfg" ]]; then die "镜像身份冲突 $ref"; fi
    if [[ $name == tools ]]; then tool_id=$actual; else images+=(--image "$info"); fi
}
images=()
IFS=$'\t' read -r name transport arch ref id cfg hash < "$bundle/images.tsv"
[[ $name == tools ]] || die '缺少工具镜像'
ensure_image "$name" "$transport" "$arch" "$ref" "$id" "$cfg" "$hash"

run=(docker run --rm --pull=never --read-only --cap-drop ALL --security-opt no-new-privileges
     --user "$(id -u):$(id -g)" --tmpfs /tmp:rw,noexec,nosuid,size=16m)
pkg_mount="type=bind,src=$bundle,dst=/bundle,readonly"
offline() { "${run[@]}" --network none "$@"; }
load_apps() {
    while IFS=$'\t' read -r name transport arch ref id cfg hash; do
        if [[ $name != tools ]]; then ensure_image "$name" "$transport" "$arch" "$ref" "$id" "$cfg" "$hash"; fi
    done < "$bundle/images.tsv"
}
if [[ $action == check-package || $action == load ]]; then
    offline --mount "$pkg_mount" "$tool_id" check-package --sha256 "$expected"
    if [[ $action == load ]]; then load_apps; fi
    echo '前端清单、部署材料和镜像核验通过'
    exit 0
fi

config=$(plain_file "$config")
site_dir=$(dirname "$config")
site_mount="type=bind,src=$config,dst=/site.yaml,readonly"
site_info=$(offline --mount "$site_mount" "$tool_id" site)
IFS=$'\t' read -r project backend proxy mode tls trust <<< "$site_info"
[[ $project =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die '项目名无效'
if [[ $action == nacos ]]; then
    [[ -n $output && ! -e $output && ! -L $output ]] || die '需指定未使用的 --output'
    nacos=$(plain_file "$nacos")
    result=$(offline --mount "$site_mount" --mount "type=bind,src=$nacos,dst=/source,readonly" "$tool_id" nacos --nacos /source)
    (set -C; printf '%s\n' "$result" > "$output")
    exit 0
fi

state=${state:-$site_dir/state}
ca=${ca:-$site_dir/ca}
[[ $state != *,* && $ca != *,* && $state != *'$'* && ! -L $state && ! -L $ca ]] || die '状态或签发路径无效'
mkdir -p -- "$state"
state=$(cd -- "$state" && pwd -P)
[[ $state != / && $state != *'$'* && $state != "$bundle" && $state != "$bundle/"* ]] || die '状态须在包外独立保存'
# 在所有临时容器、Compose 切换和恢复期间保持同一把站点锁。
lock="$state/.deploy-lock"
mkdir "$lock" || die '站点正在操作或有未清理的锁'
trap 'rmdir "$lock"' EXIT
current=''
if [[ -e $state/current ]]; then
    current=$(cat "$state/current")
    [[ $current =~ ^[0-9a-f]{12}$ ]] || die '站点记录无效'
fi
state_mount="type=bind,src=$state,dst=/state"
site_tool() { offline --mount "$site_mount" --mount "$state_mount" "$@"; }
signing_dir() {
    local parent
    parent=$(cd -- "$(dirname -- "$ca")" && pwd -P)
    ca="$parent/$(basename -- "$ca")"
    [[ $ca != */.. && $ca != */. && $ca != "$state" && $ca != "$state/"* && $state != "$ca/"* && $ca != "$bundle" && $ca != "$bundle/"* ]] || die '签发目录须与状态及制品分离'
}
init_ca() {
    [[ $tls == PRIVATE_CA ]] || die '仅 PRIVATE_CA 可初始化 CA'
    signing_dir
    mkdir -- "$ca" || die '签发目录已存在，禁止覆盖'
    offline --mount "$site_mount" --mount "type=bind,src=$ca,dst=/issuer" "$tool_id" init-ca --ca-dir /issuer
}
certificate() {
    if [[ $tls == PRIVATE_CA ]]; then
        signing_dir
        cert=$(site_tool --mount "type=bind,src=$ca,dst=/issuer,readonly" "$tool_id" issue --ca-dir /issuer --days "$days") || return 1
    elif [[ $tls == IMPORT ]]; then
        key=$(plain_file "$key"); chain=$(plain_file "$chain"); roots=$(plain_file "$roots")
        cert=$(site_tool --mount "type=bind,src=$key,dst=/key,readonly" --mount "type=bind,src=$chain,dst=/chain,readonly" \
            --mount "type=bind,src=$roots,dst=/roots,readonly" "$tool_id" import --key /key --chain /chain --roots /roots) || return 1
    else die '外部入口自行管理证书'; fi
    [[ $cert =~ ^[a-f0-9]{24}$ ]] || die '未取得证书版本'
    echo "证书版本 ${cert}，客户端信任文件 $state/tls/$cert/ca.crt"
}
case "$action" in
    init-ca) init_ca; exit ;;
    issue) [[ $tls == PRIVATE_CA ]] || die '请选择 PRIVATE_CA'; certificate; exit ;;
    import) [[ $tls == IMPORT ]] || die '请选择 IMPORT'; certificate; exit ;;
    check-cert) site_tool "$tool_id" check-cert --cert "$cert" --min-days "$minimum"; exit ;;
esac

if [[ $trust != /* ]]; then trust="$site_dir/$trust"; fi
trust=$(plain_file "$trust")
params=(--sha256 "$expected" --min-days "$minimum" --host-state "$state" --timeout "$timeout")
if [[ $swarm == 1 ]]; then params+=(--swarm); fi
mounts=(--mount "$pkg_mount" --mount "type=bind,src=$trust,dst=/trust.json,readonly")
if [[ -n $nacos ]]; then
    nacos=$(plain_file "$nacos")
    mounts+=(--mount "type=bind,src=$nacos,dst=/source,readonly")
    params+=(--nacos /source)
fi
manage() { site_tool "${mounts[@]}" "$tool_id" "${params[@]}" "$@"; }
network_check() {
    local network driver
    for network in "$backend" "$proxy"; do
        if [[ $network == - ]]; then continue; fi
        driver=$(docker network inspect "$network" --format '{{.Driver}} {{json .Options}}')
        if [[ $swarm == 1 ]]; then
            [[ $driver == "overlay "* && $driver == *'"encrypted":'* ]] || die 'Swarm 需要已加密的 overlay 网络'
        else
            [[ $driver == "bridge "* ]] || die "需要已有 bridge 网络 $network"
        fi
    done
    if [[ $swarm == 0 ]]; then docker compose version >/dev/null; fi
    if [[ -z $current ]]; then
        local found
        if [[ $swarm == 1 ]]; then found=$(docker service ls -q --filter "label=com.docker.stack.namespace=$project")
        else found=$(docker ps -aq --filter "label=com.docker.compose.project=$project"); fi
        [[ -z $found ]] || die '同名项目已存在，请使用原状态目录或独立项目名'
    fi
}
probe() {
    local record=$1 version=$2 network=host system
    local inputs=(--mount "type=bind,src=$state/releases/$record/record.json,dst=/record,readonly")
    local flags=(probe --record /record --timeout "$timeout")
    if [[ $version != - ]]; then
        inputs+=(--mount "type=bind,src=$state/tls/$version/ca.crt,dst=/root.crt,readonly")
        flags+=(--ca /root.crt)
    elif [[ -n ${SSL_CERT_FILE:-} ]]; then
        inputs+=(--mount "type=bind,src=$(plain_file "$SSL_CERT_FILE"),dst=/root.crt,readonly")
        flags+=(--ca /root.crt)
    fi
    system=$(docker info --format '{{.OperatingSystem}}') || return 1
    if [[ $system == *'Docker Desktop'* ]]; then network=bridge; flags+=(--desktop); fi
    "${run[@]}" --network "$network" "${inputs[@]}" "$tool_id" "${flags[@]}"
}
stack() {
    local file="$state/releases/$1/compose.json" op=$2
    if [[ $swarm == 1 ]]; then
        if [[ $op == up ]]; then docker stack deploy --resolve-image never -c "$file" "$project"
        else docker stack rm "$project"; fi
    else
        local cmd=(docker compose --env-file /dev/null -p "$project" -f "$file")
        if [[ $op == up ]]; then "${cmd[@]}" up -d --no-build --pull never --wait
        else "${cmd[@]}" down; fi
    fi
}
select_record() {
    local row
    row=$(manage "$@") || return 1
    read -r record version <<< "$row"
    [[ $record =~ ^[a-f0-9]{12}$ && ( $version == - || $version =~ ^[a-f0-9]{24}$ ) ]]
}

case "$action" in
    status) manage status; exit ;;
    verify) select_record verify; probe "$record" "$version"; exit ;;
    plan) select_record plan --cert "$cert"; exit ;;
    rollback) network_check; select_record rollback ;;
    *)
        network_check
        if [[ $action == install && -n $current ]]; then die '已安装，请使用 apply 更新'; fi
        manage check
        if [[ $action == check ]]; then
            if [[ -n $cert ]]; then manage check-cert --cert "$cert"; fi
            echo '站点、网络和制品检查通过'
            exit 0
        fi
        if [[ $action == renew ]]; then
            select_record renew
            certificate
        elif [[ $action == install && $mode == STANDALONE && -z $cert ]]; then
            if [[ $tls == PRIVATE_CA && ! -e $ca ]]; then init_ca; fi
            certificate
        fi
        load_apps
        select_record apply --cert "$cert" "${images[@]}" ;;
esac

# current 仅在两个入口都通过真实 HTTPS 探测后提交。
candidate=$record
recover() {
    trap - INT TERM HUP
    if [[ -n $current ]] && select_record restore && [[ $record == "$current" ]]; then
        echo "切换失败，恢复上一套配置 $current" >&2
        if ! stack "$current" up || ! probe "$record" "$version"; then echo '恢复未通过探测，请检查现场' >&2; fi
    else
        echo '无可安全恢复的版本，撤下本次入口' >&2
        stack "$candidate" down || echo '撤下失败，请核对现场项目' >&2
    fi
    exit 1
}
trap recover INT TERM HUP
if ! stack "$candidate" up || ! probe "$candidate" "$version"; then recover; fi
printf '%s' "$candidate" > "$state/current-$candidate" && mv -f "$state/current-$candidate" "$state/current" || recover
trap - INT TERM HUP
echo "已启用 $candidate"
