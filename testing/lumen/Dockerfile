# A disposable stand-in for the server: clean Ubuntu with systemd and its own Docker daemon.
FROM ubuntu:24.04
RUN --mount=type=secret,id=ca,target=/run/ca.crt,mode=0444 \
  sed -i 's|http://|https://|' /etc/apt/sources.list.d/ubuntu.sources \
  && apt-get -o Acquire::https::CAInfo=/run/ca.crt update -q \
  && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::https::CAInfo=/run/ca.crt install -yq --no-install-recommends \
     systemd systemd-sysv dbus docker.io docker-compose-v2 python3 curl iproute2 iptables ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && systemctl mask systemd-resolved systemd-networkd getty.target console-getty.service \
  && mkdir -p /etc/docker && echo '{"insecure-registries":["172.17.0.1:5000"],"storage-driver":"overlay2"}' > /etc/docker/daemon.json
VOLUME /var/lib/docker
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
