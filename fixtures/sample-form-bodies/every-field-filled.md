### Project name

web

### Stage

Production

### Environment name

web-production

### Region

East

### Zone

Zone 4

### Services

Database, Cache, Queue, Public endpoint

### Database size

Medium

### Number of instances

3

### Network range

10.20.0.0/22

### Approver

approver-1

### Why does this need production?

Customer traffic.
It needs a service level agreement.

<details>
<summary>Form data</summary>

```json
{"form":"new-environment","fields":{"project":"web","stage":"production","environmentName":"web-production","region":"east","zone":"zone-4","services":["database","cache","queue","public-endpoint"],"databaseSize":"medium","instances":"3","networkRange":"10.20.0.0/22","approver":"approver-1","justification":"Customer traffic.\nIt needs a service level agreement."},"fixed":{"queue":"infrastructure"}}
```

</details>