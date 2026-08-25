/* Payment Integration JS */

function checkPass() {
    try {
        const pass = localStorage.getItem('pdfk_pass');
        if (!pass) return false;
        const data = JSON.parse(pass);
        return data.expires > Date.now();
    } catch { return false; }
}

function payFor(plan, amount, callback) {
    let rzpKey = "";
    fetch('/payment-key').then(res=>res.json()).then(data => {
        rzpKey = data.key;
        return fetch('/create-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: amount })
        });
    }).then(res => res.json()).then(order => {
        if (!order || !order.id) {
            alert('Failed to initialize payment.');
            return;
        }

        const options = {
            key: rzpKey, 
            amount: order.amount,
            currency: order.currency,
            name: "PDFKro AI",
            description: plan === 'onetime' ? 'One Time AI Edit' : (plan === 'day' ? '24 Hours Pass' : '1 Month Pass'),
            order_id: order.id,
            handler: function (response) {
                fetch('/verify-payment', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(response)
                }).then(res => res.json()).then(data => {
                    if (data.success) {
                        let duration = 0;
                        if (plan === 'onetime') duration = 2 * 60 * 60 * 1000; // 2 hours
                        if (plan === 'day') duration = 24 * 60 * 60 * 1000;
                        if (plan === 'month') duration = 30 * 24 * 60 * 60 * 1000;
                        
                        localStorage.setItem('pdfk_pass', JSON.stringify({
                            expires: Date.now() + duration, plan: plan
                        }));
                        
                        document.getElementById('paymentModal').style.display = 'none';
                        if (callback) callback();
                    } else {
                        alert('Payment verification failed.');
                    }
                });
            },
            theme: { color: "#0066FF" }
        };
        const rzp = new window.Razorpay(options);
        rzp.open();
    }).catch(err => {
        console.error(err);
        alert('Payment error.');
    });
}
