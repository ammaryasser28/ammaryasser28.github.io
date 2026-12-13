<!--
  Lab source. tools/labs.mjs turns this file into labs/deploy-wazuh-siem/index.html.
  Conventions:
    ## Scenario / ## Before you start / ## Lab environment ... sections shown before the parts
    # Part N: Title {kind}      kind = setup, build, attack, detect, mitigate or verify
    ### Task N: Title
    **What to do** / **Run** / **Verify** / **Expected result**   the steps of a task
    ![Caption](img/file.webp)  on its own line: a numbered figure with that caption
    > [!NOTE] / [!TIP] / [!WARNING] / [!SAFETY] / [!IP]           a callout ([!IP] also shows the reader's IP box)
    <WAZUH_SERVER_IP>, <VICTIM_IP>, <KALI_IP>                      replaced by the reader's own IPs
    ## Checklist / ## Safety                                       sections shown after the parts
-->

## Scenario

You are a SOC analyst setting up a new monitoring environment. Before you can detect any web attack, you have to stand up the environment itself: deploy a **Wazuh SIEM** server, connect a **victim web server** (DVWA) through a Wazuh **agent**, and keep a **Kali** attacker ready. By the end, Wazuh receives the victim's logs live, ready for attack detection.

## Before you start

- Basic Linux terminal: `cd`, `sudo`, `nano`, `systemctl`
- How to create and configure VMs in VMware
- Basic networking: IP addresses and `ping`

## Lab environment

| Machine | OS | Role |
|---|---|---|
| Wazuh Server | Ubuntu 22.04 or 24.04 LTS | Runs Wazuh: manager, indexer and dashboard |
| Victim | Ubuntu 22.04 or 24.04 LTS | DVWA web app and the Wazuh agent: the monitored host |
| Kali | Kali Linux | Attacker: sends the test traffic at the end |

```topology
network: VMware NAT network (VMnet8)
Kali | Kali Linux · attacker | attacker
Victim | Apache · DVWA · Wazuh agent | victim
Wazuh Server | Manager · Indexer · Dashboard | siem
Kali -> Victim : web requests
Victim -> Wazuh Server : logs via the agent
```

Ubuntu 22.04 and 24.04 are the Ubuntu versions Wazuh 4.14 officially supports. The victim in this lab's screenshots runs Ubuntu 26.04 LTS, where the same steps also worked.

> [!IP]
> **Every IP address in this lab is only an example.** VMware's NAT gives each VM its own address, so the IPs on your machines will almost certainly be different from the ones below and from the ones in the screenshots. In Task 2 you find your real IPs: from then on, wherever you see `<WAZUH_SERVER_IP>` or `<VICTIM_IP>`, type **your** address, not the example. Enter your IPs in the box below and every command on this page uses them.

The example plan the screenshots were taken with:

Give the Wazuh Server at least 2 CPU cores (Wazuh recommends 4 vCPU and 8 GB of RAM for up to 25 agents). Its installer refuses to run with less than 4 GB of RAM or 2 cores.

| Machine | Example IP | RAM | Disk |
|---|---|---|---|
| Wazuh Server | 192.168.71.129 | **8 GB** recommended, 4 GB minimum | **50 GB** |
| Victim | 192.168.71.131 | 2 GB | 25 GB |
| Kali | 192.168.71.130 | 2–4 GB | 25 GB |

# Part 1: Prepare the VMs and the network {setup}

### Task 1: Put all three VMs on the same NAT network

**What to do**

1. Shut down the three VMs.
2. For **each** VM, open **VMware → VM → Settings → Network Adapter**, choose **NAT** and click **OK**.
3. Power on all three VMs.

**Verify**

All three adapters are set to **NAT** (VMnet8 by default).

**Expected result**

The three VMs share one NAT network: they can reach each other **and** the internet. That internet access is what lets you install Wazuh, DVWA and the agent, while NAT still keeps the vulnerable DVWA unreachable from the outside internet.

![The Kali VM in VMware with its Network Adapter set to NAT. The Victim and the Wazuh Server get the same setting.](img/wazuh-01.webp)

### Task 2: Record each VM's IP and test connectivity

**What to do**

On **each** VM, find its IP address.

**Run**

```bash
ip a
```

**Expected result**

Each VM shows an IPv4 address on the NAT subnet. **Write all three down**: you will use the Wazuh Server IP and the Victim IP many times below. Your addresses will not match the example ones in this lab, and that is normal.

**Verify**

From the **Victim**, confirm it can reach the **Wazuh Server**. Replace `<WAZUH_SERVER_IP>` with your Wazuh Server's IP:

```bash
ping -c 3 <WAZUH_SERVER_IP>
```

**Expected result**

Three successful replies: the machines can see each other. If the ping fails, the agent will never reach the manager, so fix this first.

![The victim pings the Wazuh server (192.168.71.129 here; yours will differ): 3 packets sent, 3 received, 0% packet loss.](img/wazuh-02.webp)

# Part 2: Deploy the Wazuh server (all-in-one) {build}

### Task 3: Download and run the Wazuh installer

**What to do**

On the **Wazuh Server** VM, download Wazuh's official all-in-one install script. The `-a` flag installs the manager, indexer and dashboard together on this one machine.

**Run**

```bash
curl -sO https://packages.wazuh.com/4.14/wazuh-install.sh
head -n 1 wazuh-install.sh
```

**Expected result**

The first line printed is `#!/bin/bash`, which confirms the script downloaded correctly.

**Run**

```bash
sudo bash ./wazuh-install.sh -a
```

**Verify**

Wait for it to finish (several minutes), then read the last lines of the output.

**Expected result**

It ends with `INFO: Installation finished.`, after the lines `INFO: You can access the web interface https://<wazuh-dashboard-ip>:443`, `User: admin` and a generated `Password:`. Save that password: you log in with it in the next task. If instead it stops at the start with *"Your system does not meet the recommended minimum hardware requirements of 4Gb of RAM and 2 CPU cores"*, give the VM more RAM or CPU cores and run it again.

![The end of the installer output: the dashboard address and the generated admin credentials (the password is blurred here).](img/wazuh-03.webp)

### Task 4: Log in to the Wazuh dashboard

**What to do**

If you missed the admin password, print it from the file the installer created:

**Run**

```bash
sudo tar -O -xvf wazuh-install-files.tar wazuh-install-files/wazuh-passwords.txt
```

**Expected result**

The file prints the `admin` user's password: look for `indexer_username: 'admin'` and the password under it.

**What to do**

On **any VM with a browser** (or the host), open `https://<WAZUH_SERVER_IP>`, accept the self-signed certificate warning, and log in as `admin` with the password above.

**Expected result**

The Wazuh dashboard opens. This is the SOC analyst's screen for every investigation that follows.

![The Wazuh login page, served over HTTPS by the Wazuh server.](img/wazuh-04.webp)

![The Wazuh overview after the first login. No agents are registered yet.](img/wazuh-05.webp)

# Part 3: Set up the victim web server (DVWA) {build}

### Task 5: Install the web stack and download DVWA

**What to do**

On the **Victim** VM, install Apache, MariaDB, PHP and Git, then download DVWA into the web root.

**Run**

```bash
sudo apt update
sudo apt install -y apache2 mariadb-server php libapache2-mod-php php-mysql php-gd git
```

**Run**

```bash
sudo systemctl enable --now apache2 mariadb
```

This command prints no output. It starts the web and database services and enables them at boot.

**Run**

```bash
sudo git clone https://github.com/digininja/DVWA.git /var/www/html/dvwa
```

**Expected result**

DVWA is cloned into `/var/www/html/dvwa`. Browsing to `http://<VICTIM_IP>/dvwa/` now shows a DVWA *"config file not found"* message. That is expected at this point: you create the config file and the database in the next task.

![DVWA before it is configured: the expected "config file not found" message.](img/wazuh-06.webp)

### Task 6: Create the DVWA database and config

**What to do**

Create the database and the user DVWA expects:

**Run**

```bash
sudo mysql -e "CREATE DATABASE dvwa; CREATE USER 'dvwa'@'localhost' IDENTIFIED BY 'p@ssw0rd'; CREATE USER 'dvwa'@'127.0.0.1' IDENTIFIED BY 'p@ssw0rd'; GRANT ALL PRIVILEGES ON dvwa.* TO 'dvwa'@'localhost'; GRANT ALL PRIVILEGES ON dvwa.* TO 'dvwa'@'127.0.0.1'; FLUSH PRIVILEGES;"
```

This prints no output. It creates the `dvwa` database and user (password `p@ssw0rd`) for **both** `localhost` and `127.0.0.1`, so it works whichever one DVWA's config uses. That avoids DVWA's most common "could not connect to the database" error.

**What to do**

Create DVWA's config from its template (the defaults already use database `dvwa`, user `dvwa` and password `p@ssw0rd`) and fix the folder's ownership:

**Run**

```bash
sudo cp /var/www/html/dvwa/config/config.inc.php.dist /var/www/html/dvwa/config/config.inc.php
sudo chown -R www-data:www-data /var/www/html/dvwa
```

These print no output. They copy the default config and give the folder to the web server's user.

**Expected result**

The config file exists at `/var/www/html/dvwa/config/config.inc.php` and the `dvwa` folder is owned by `www-data`. If `setup.php` in the next task ever shows a database error, open that config and check that `db_user = 'dvwa'`, `db_password = 'p@ssw0rd'` and `db_database = 'dvwa'` match what you created.

![Creating the DVWA database and user, copying the config and fixing ownership: none of the commands print anything.](img/wazuh-07.webp)

### Task 7: Finish the DVWA setup and set security to Low

**What to do**

1. In any browser in the lab, open `http://<VICTIM_IP>/dvwa/setup.php`.
2. Scroll down and click **Create / Reset Database**.

![The DVWA setup page and its Create / Reset Database button.](img/wazuh-08.webp)

3. DVWA shows **Setup successful!** and sends you to the login page after a few seconds. Log in with username `admin` and password `password`.

![The DVWA home page after logging in as admin.](img/wazuh-09.webp)

4. Open **DVWA Security** in the left menu, set the level to **Low** and click **Submit**.

![DVWA Security: choose Low, then Submit.](img/wazuh-10.webp)

**Verify**

Open the **SQL Injection** page from the left menu.

**Expected result**

The SQL Injection page opens with its **User ID** box, and the bottom of the left menu shows **Security Level: low**. DVWA is installed, you are logged in, and it is set up as a deliberately vulnerable target.

# Part 4: Install and connect the Wazuh agent {build}

### Task 8: Deploy the agent on the victim

**What to do**

Use the dashboard's built-in wizard, so the command always matches your Wazuh version.

1. In the Wazuh dashboard, click **Deploy new agent** on the Overview page (Figure 4), or open the menu → **Agents management** → **Summary** → **Deploy new agent**.
2. Select **DEB amd64** as the package.
3. In **Server address**, enter your **Wazuh Server IP**.
4. In **Assign an agent name**, type `victim-dvwa`.
5. Copy the command it generates, then paste it and run it on the **Victim** VM.

**Run**

Then start the agent (the wizard shows these too):

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now wazuh-agent
```

**Verify**

```bash
sudo systemctl status wazuh-agent
```

**Expected result**

The agent service is `active (running)`.

![The wazuh-agent service is active (running) on the victim.](img/wazuh-11.webp)

### Task 9: Tell the agent to monitor the web logs

**What to do**

For Wazuh to see web attacks, the agent has to read Apache's access log. When the agent is installed, it adds the common log files that already exist on the machine to its config, so Apache's log may be there already. Check on the **Victim**:

**Run**

```bash
sudo grep -n "apache2/access.log" /var/ossec/etc/ossec.conf
```

**Expected result**

If it prints a line with `/var/log/apache2/access.log`, the agent already reads the log: skip to the restart command below. If it prints nothing, add the log as follows.

**Run**

```bash
sudo nano /var/ossec/etc/ossec.conf
```

**What to do**

Add this block just before the closing `</ossec_config>` tag at the very bottom, then save (`Ctrl+O`, `Enter`) and exit (`Ctrl+X`):

```xml
<localfile>
  <log_format>apache</log_format>
  <location>/var/log/apache2/access.log</location>
</localfile>
```

**Run**

```bash
sudo systemctl restart wazuh-agent
```

This prints no output. From now on the agent ships every Apache request to Wazuh.

**Expected result**

The agent restarts without errors, and its config reads `/var/log/apache2/access.log`. Check that it is still running with `sudo systemctl status wazuh-agent`.

![The wazuh-agent service is active (running) again after the restart.](img/wazuh-12.webp)

### Task 10: Confirm the agent is active in Wazuh

**What to do**

In the Wazuh dashboard, open the menu → **Agents management** → **Summary**.

**Verify**

Find the `victim-dvwa` agent in the list.

**Expected result**

The agent shows the status **active** (green dot), with its IP address and operating system. If it shows **Disconnected**, re-check the server IP you entered in Task 8 and that the ping in Task 2 worked.

![Wazuh's Endpoints page: victim-dvwa is registered and active.](img/wazuh-13.webp)

# Part 5: Verify the whole pipeline end to end {verify}

### Task 11: Generate traffic and see it in Wazuh

**What to do**

From the **Kali** VM, request a few pages that don't exist on the victim's web app (use your Victim's IP). A normal 200 OK page view is logged but raises no alert, while these 404s produce web events you can see:

**Run**

```bash
for i in 1 2 3 4 5; do curl -s http://<VICTIM_IP>/dvwa/notfound_$i; done
```

**What to do**

In the Wazuh dashboard, open **Threat Hunting** (or **Discover**), select the `victim-dvwa` agent and set the time range to **Last 15 minutes**.

**Verify**

Look for the new web events from the Apache access log, and open one to check its source IP.

**Expected result**

Threat Hunting shows new web events from the `victim-dvwa` agent, with web rule IDs in the `31xxx` range. Opening one shows a **source IP equal to Kali's IP**: proof that the full chain works, **Kali → Victim (Apache) → agent → Wazuh**. Your SOC environment is live.

![Threat Hunting: the five requests from Kali arrive as "Web server 400 error code" events, rule 31101.](img/wazuh-14.webp)

## Checklist

- [ ] All three VMs are on the same NAT network and can ping each other
- [ ] The Wazuh dashboard opens at `https://<WAZUH_SERVER_IP>` and you can log in
- [ ] DVWA loads at `http://<VICTIM_IP>/dvwa/` and is set to **Low**
- [ ] The `victim-dvwa` agent shows **Active** in the dashboard
- [ ] A request from Kali shows up as an event in Wazuh

## Safety

- Keep all three VMs on **NAT**. Never switch to **Bridged**: that would put the deliberately vulnerable DVWA on your real network. NAT already blocks inbound access from the internet, so DVWA stays isolated while it can still download updates.
- The credentials and keys in this lab are for this isolated lab only. Never reuse them anywhere real.
- This lab only builds and verifies the environment. It runs no attacks.
