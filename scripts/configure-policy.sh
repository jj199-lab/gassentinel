#!/usr/bin/env bash

set -euo pipefail

RPC="https://atlantic.dplabs-internal.com"

SENTINEL="0xef08f0f7da43FBF1D03AA6451222540ce2148925"

A="0x7772402c42eA1c02153190A4d448De031056DCD1"

B="0xE20fF81C325Fe41b3bf2bfa5C0dAF2235A436738"

APP="0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983"

ACCOUNT="gassentinel-deployer"

EXECUTION=$(cast keccak "EXECUTION")
MAINTENANCE=$(cast keccak "MAINTENANCE")
STANDARD=$(cast keccak "STANDARD")

HASH_1=$(cast keccak "$(cast calldata 'run(uint256)' 1)")
HASH_2=$(cast keccak "$(cast calldata 'run(uint256)' 2)")

ZERO_HASH="0x$(printf '%064d' 0)"

GRANT_SIG="grantCapability(address,bytes32,address,bytes4,uint32,uint64,uint128,uint256,uint64)"

GET_SIG="getCapability(address,bytes32)((address,bytes4,uint32,uint64,uint128,uint256,uint64,bool,bool))"

MODE="${1:---dry-run}"

if [[ "$MODE" != "--dry-run" && "$MODE" != "--broadcast" ]]; then
    echo "Usage: $0 [--dry-run|--broadcast]"
    exit 1
fi

[[ "$(cast chain-id --rpc-url "$RPC")" == "688689" ]] || {
    echo "ERROR: Wrong chain"
    exit 1
}

OWNER=$(cast call "$SENTINEL" "owner()(address)" \
    --rpc-url "$RPC")

[[ "${OWNER,,}" == "${B,,}" ]] || {
    echo "ERROR: Unexpected contract owner"
    exit 1
}

send_admin() {
    local signature="$1"
    shift

    echo "=== $signature ==="

    cast call "$SENTINEL" "$signature" "$@" \
        --from "$B" \
        --rpc-url "$RPC"

    if [[ "$MODE" == "--broadcast" ]]; then
        cast send "$SENTINEL" "$signature" "$@" \
            --account "$ACCOUNT" \
            --rpc-url "$RPC" \
            --gas-price 2000000000 \
            --priority-gas-price 0 \
            --gas-limit 300000
    fi
}

grant() {
    local user="$1"
    local id="$2"
    local budget="$3"
    local calls="$4"

    local result
    result=$(cast call "$SENTINEL" "$GET_SIG" \
        "$user" "$id" --rpc-url "$RPC")

    if [[ "$result" == *"true, false)"* ]]; then
        echo "Capability already exists; verify manually:"
        echo "$result"
        return 0
    elif [[ "$result" == *"true, true)"* ]]; then
        echo "ERROR: Capability has been revoked"
        exit 1
    fi

    send_admin "$GRANT_SIG" \
        "$user" "$id" "$APP" \
        0xa444f5e9 36 300000 \
        10000000000 "$budget" "$calls"
}

restrict() {
    local user="$1"
    local id="$2"
    local hash="$3"

    local current
    current=$(cast call "$SENTINEL" \
        "requiredCalldataHash(address,bytes32)(bytes32)" \
        "$user" "$id" --rpc-url "$RPC")

    if [[ "$current" == "$hash" ]]; then
        echo "Intent already restricted correctly"
        return 0
    fi

    if [[ "$current" != "$ZERO_HASH" ]]; then
        echo "ERROR: Conflicting irreversible restriction"
        exit 1
    fi

    send_admin "restrictIntent(address,bytes32,bytes32)" \
        "$user" "$id" "$hash"
}

echo "GasSentinel configuration"
echo "Mode: $MODE"

if [[ "$MODE" == "--broadcast" ]]; then
    send_admin "setPaused(bool)" true
fi

grant "$A" "$EXECUTION" 20000000000000000 10
grant "$A" "$MAINTENANCE" 10000000000000000 5
grant "$B" "$STANDARD" 10000000000000000 5

if [[ "$MODE" == "--broadcast" ]]; then
    restrict "$A" "$EXECUTION" "$HASH_1"
    restrict "$A" "$MAINTENANCE" "$HASH_2"

    echo "Policy configured; left paused for verification."
else
    echo "Grant simulations complete."
    echo "Restrictions require existing on-chain grants."
fi
