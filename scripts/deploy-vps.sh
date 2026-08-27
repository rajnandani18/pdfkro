#!/bin/bash

# ==============================================================================
# PDFKro VPS Deployment & HTTPS (SSL) Setup Script
# Target OS: Ubuntu 20.04 / 22.04 / 24.04 LTS
# ==============================================================================

# Exit immediately if any command returns a non-zero status
set -e

# Configuration variables
DOMAIN="pdfkro.com"
EMAIL="admin@pdfkro.com" # Change this to receive Let's Encrypt expiry notifications
PORT=8080

echo "========================================================"
echo " Starting VPS Setup & Deployment for $DOMAIN"
echo "========================================================"

# 1. Update System Packages
echo "--> Updating system packages..."
sudo apt update && sudo apt upgrade -y

# 2. Install Node.js (NodeSource 20.x LTS)
echo "--> Installing Node.js 20..."
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verify Node installation
node -v
npm -v

# 3. Install PM2 (Process Manager)
echo "--> Installing PM2 globally..."
sudo npm install -g pm2

# 4. Install Nginx Web Server
echo "--> Installing Nginx..."
sudo apt install -y nginx

# 5. Configure Nginx Reverse Proxy Config block
echo "--> Configuring Nginx reverse proxy..."
NGINX_CONF="/etc/nginx/sites-available/$DOMAIN"

sudo bash -c "cat > $NGINX_CONF" <<EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_cache_bypass \$http_upgrade;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

# Enable Nginx block and remove default config
echo "--> Enabling site configuration..."
sudo ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# Test & Restart Nginx
sudo nginx -t
sudo systemctl restart nginx

# 6. Configure UFW Firewall
echo "--> Configuring Firewall rules..."
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
echo "y" | sudo ufw enable

# 7. Install Certbot & Request SSL (HTTPS) Certificate
echo "--> Installing Let's Encrypt Certbot..."
sudo apt install -y certbot python3-certbot-nginx

echo "--> Obtaining SSL Certificate..."
# Request SSL and configure automatic redirects in Nginx
sudo certbot --nginx -d $DOMAIN -d www.$DOMAIN --non-interactive --agree-tos -m $EMAIL --redirect

# Test automatic renewal cronjob
sudo certbot renew --dry-run

# 8. Start Application using PM2
echo "--> Starting PDFKro application via PM2..."
# Navigate to the workspace folder (assumes running from workspace root)
if [ -f "index.js" ]; then
    pm2 start index.js --name "pdfkro"
else
    echo "WARNING: index.js not found in current folder. Run 'pm2 start index.js --name pdfkro' inside your project root."
fi

# Configure PM2 to start on system boot
echo "--> Configuring PM2 startup scripts..."
pm2 save
pm2 startup | tail -n 1 | bash
pm2 save

echo "========================================================"
echo " Setup Complete!"
echo " Your application is now live at: https://$DOMAIN"
echo "========================================================"
