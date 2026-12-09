# Tabulate · 90-second live demo

Open **Dinner for two** from Overview. Scroll to **Fries for the table** so the assignment buttons and receipt check are visible. Keep the app on screen. The cues below give you time to click, wait for a value to change, and let the audience read it.

| Time | What to show | What to say |
| --- | --- | --- |
| 0–15 sec | Point to the initial $78 receipt total. | “Alex ordered grilled cheese. Blair ordered steak and paid the $78 check. Splitting evenly costs Alex $39. Tabulate lets Alex see what they actually owe.” |
| 15–30 sec | Turn Blair off on **Fries for the table**. Show Alex at $26. Turn Blair back on and wait for $19.50. | “If Alex eats all the fries, their share is $26. Share the fries, and it drops to $19.50. The receipt still totals $78.” |
| 30–50 sec | Choose **Review split**, open **Alex**, then select **Compare splits**. Point out the reimbursement. | “Here’s Alex’s sandwich, half the fries, tax, and tip. Every line adds up. Alex owes Blair $19.50, half what an equal split would charge.” |
| 50–68 sec | Click **Save receipt**. Keep the settlement visible. | “React manages the receipt book. When I change an assignment, the browser sends the item weights to my Express API. The server calculates the split and saves the receipt when I click Save.” |
| 68–90 sec | Point to the balanced receipt and leave the final numbers on screen. | “Rounding was tricky. Three shares of $3.33 lose a cent on a $10 item. I use whole cents and give the leftover cent to the largest fractional remainder. Next I’d support two people paying the original check.” |

The three numbers to remember are **$78 total, $39 equal, $19.50 for Alex**. Rehearse aloud once with the actual app. The silent Gradescope walkthrough is a separate deliverable.

**If you open the hosted website**, use this line at 50–68 seconds: “React manages the receipt book. When I change an assignment, the browser sends the item weights to my API. A Cloudflare Worker calculates the split, and Save stores the receipt in D1 for my account.” The hosted app and the Express version use the same calculation code. The table above is the script for the Mac and GitHub Codespaces versions.

## Questions you should be able to answer

- **Why have a server?** The same API validates and calculates bills for the preview and final result. The browser can’t invent a trustworthy saved total by sending one. Saved receipts survive a server restart.
- **What changes when I click someone’s name?** The editor changes their weight on that item. A short delay batches rapid edits. A fetch request sends the bill as JSON. The server returns each person’s amounts in cents, and the page displays them as dollars.
- **How does weighted splitting work?** The pizza example assigns two shares to Sam and one each to Jo and Lee. Sam gets half the pizza cost, and the others get one quarter each.
- **Who gets a spare cent?** The person with the largest unpaid fraction gets the first cent. If fractions tie, the person's order on the bill breaks the tie. Repeating the same bill gives the same result.
- **What if the receipt is wrong?** An unassigned item or a difference from the printed total produces a visible message. Reimbursement instructions become available once the check reconciles.
- **Where does the data go?** The download runs locally. In the default mode it saves an on-disk JSON file. If started with a MongoDB connection, it uses Mongoose and MongoDB. Describe the mode you are actually running. The two storage adapters share the same API.
