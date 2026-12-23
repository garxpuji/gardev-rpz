#!/bin/bash
set -euo pipefail
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends qemu-system-x86 qemu-utils cloud-image-utils
test -c /dev/kvm
work=$(mktemp -d)
git archive --format=tar.gz HEAD >"$work/repo.tgz"
cd "$work"
url=https://cloud.debian.org/images/cloud/trixie/latest
img=debian-13-genericcloud-amd64.qcow2
curl -fsSLO --retry 3 "$url/$img"
curl -fsSLO --retry 3 "$url/SHA512SUMS"
grep " $img$" SHA512SUMS|sha512sum -c -
qemu-img resize "$img" 14G
ssh-keygen -q -t ed25519 -N '' -f lab
printf '#cloud-config\nusers:\n  - name: lab\n    shell: /bin/bash\n    sudo: ALL=(ALL) NOPASSWD:ALL\n    ssh_authorized_keys:\n      - %s\n' "$(cat lab.pub)" >user-data
cloud-localds seed.iso user-data
sudo qemu-system-x86_64 -enable-kvm -cpu host -smp 2 -m 4096 -display none -serial file:console.log -daemonize -pidfile qemu.pid \
 -drive file="$img",if=virtio,format=qcow2 -drive file=seed.iso,if=virtio,format=raw,readonly=on \
 -nic user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:2222-:22
trap 'sudo kill "$(sudo cat qemu.pid)" || true' EXIT
guest(){ ssh -o BatchMode=yes -o ConnectTimeout=4 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$work/known" -p2222 -i lab lab@127.0.0.1 "$@"; }
for i in {1..50};do if guest true 2>/dev/null;then break;fi;sleep 3;done
guest 'cloud-init status --wait || test $? = 2'
guest 'tar xz && sudo bash test/full-vm.sh' <repo.tgz
boot=$(guest cat /proc/sys/kernel/random/boot_id)
guest 'sudo systemctl reboot' || true
sleep 10
for i in {1..50};do if guest 'systemctl is-active named gardev-rpz.timer && sudo rndc zonestatus gardev-rpz' 2>/dev/null;then break;fi;sleep 3;done
test "$boot" != "$(guest cat /proc/sys/kernel/random/boot_id)"
guest 'set -e;systemctl is-active named;systemctl is-active gardev-rpz.timer;sudo gardev-rpz status'
echo REBOOT_OK
