# Subnet Calculator

A visual tool for planning IP address allocation by dividing and joining subnets.

## Features

- **Divide**: Split any subnet into two halves
- **Join**: Merge two halves of the same subnet back together
- **Columns**: Show or hide the subnet, netmask, range, useable IPs and host count
- **Share**: The URL follows your work, columns included, and can be bookmarked or shared
- **Persistence**: Your last network and columns are saved in the browser

## Usage

1. Enter a network address (such as `10.0.0.0`) and prefix (such as `16`)
2. Click "Update" or press Enter
3. Click "Divide" on a row to split that subnet
4. Click an arrow under "Join" to merge a subnet with its other half
5. Use "Share URL" to copy a link to your work, or "Reset" to start again

| Column | Description |
|--------|-------------|
| Subnet | Network address with CIDR notation |
| Netmask | Subnet mask in dotted decimal format |
| Range | Full address range (network to broadcast) |
| Useable IPs | First and last useable host addresses |
| Hosts | Number of useable host addresses |

## URL Parameters

- `?state=<encoded-json>` - The network, as `{"network": "10.0.0.0", "prefix": 16, "subnets": ["10.0.0.0/17", "10.0.128.0/17"]}`
- `?columns=subnet,netmask,hosts` - Columns to show, or `none`. Left out when they are the defaults: subnet, range, useable and hosts

## Technical Notes

- Supports prefixes from /8 to /30
- Corrects an address inside a network to the start of that network
- Subnets in a link must fill the network exactly; otherwise the undivided network opens
- Links are limited to 1,500 characters

## Created

2026-01-24 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. The URL follows your work and carries the chosen columns, Enter updates the network, and Divide and Join work from the keyboard.
