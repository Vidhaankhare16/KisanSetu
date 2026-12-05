// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

// Anchors government scheme approvals on the ledger.
// Only hashes are stored: the farmer DID (keyed hash held off-chain), the
// scheme identifier and a hash of the application record. Personal data
// never leaves the platform (DPDP Act, 2023).
contract EntitlementRegistry {
    error Unauthorized();
    error AlreadyAnchored();
    error ZeroAddress();

    address public admin;
    mapping(address => bool) public approvers;

    struct Anchor {
        bytes32 farmerDID;
        bytes32 schemeId;
        uint64 approvedAt;
        address approver;
    }

    // applicationHash => anchor
    mapping(bytes32 => Anchor) private anchors;
    uint256 public totalAnchored;

    event ApproverSet(address indexed account, bool enabled);
    event EntitlementApproved(
        bytes32 indexed farmerDID,
        bytes32 indexed schemeId,
        bytes32 indexed applicationHash,
        address approver,
        uint64 timestamp
    );

    constructor() {
        admin = msg.sender;
        approvers[msg.sender] = true;
        emit ApproverSet(msg.sender, true);
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert Unauthorized();
        _;
    }

    function setApprover(address account, bool enabled) external onlyAdmin {
        if (account == address(0)) revert ZeroAddress();
        approvers[account] = enabled;
        emit ApproverSet(account, enabled);
    }

    function anchorApproval(
        bytes32 farmerDID,
        bytes32 schemeId,
        bytes32 applicationHash
    ) external {
        if (!approvers[msg.sender]) revert Unauthorized();
        if (anchors[applicationHash].approvedAt != 0) revert AlreadyAnchored();
        uint64 ts = uint64(block.timestamp);
        anchors[applicationHash] = Anchor(farmerDID, schemeId, ts, msg.sender);
        unchecked { ++totalAnchored; }
        emit EntitlementApproved(farmerDID, schemeId, applicationHash, msg.sender, ts);
    }

    function verifyApproval(bytes32 applicationHash)
        external
        view
        returns (bool exists, bytes32 farmerDID, bytes32 schemeId, uint64 approvedAt, address approver)
    {
        Anchor memory a = anchors[applicationHash];
        return (a.approvedAt != 0, a.farmerDID, a.schemeId, a.approvedAt, a.approver);
    }
}
